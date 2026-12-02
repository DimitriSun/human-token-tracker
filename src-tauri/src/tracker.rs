use crate::ink_engine::InkEntropyEngine;
use crate::models::{
    AppSettings, DashboardSnapshot, DebugInspectionResult, TelemetryLogEntry, TokenTotals,
};
use crate::storage::Ledger;
use crate::win_hooks::{self, HookEvent};
use chrono::Local;
use std::collections::VecDeque;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const MAX_LOGS: usize = 40;
const SCAN_COOLDOWN_MS: u128 = 1200;
const SCROLL_DEBOUNCE_MS: u128 = 450;
const WINDOW_DEBOUNCE_MS: u128 = 350;

pub struct TrackerState {
    pub ledger: Ledger,
    pub engine: InkEntropyEngine,
    pub session_start: Instant,
    pub session_totals: TokenTotals,
    pub active_app: String,
    pub status: String,
    pub last_scan_ms: f32,
    pub logs: VecDeque<TelemetryLogEntry>,
    pub next_log_id: u64,
    /// Rolling 10-second TPS samples: (Instant, tokens)
    pub recent_tokens: VecDeque<(Instant, u64)>,
    pub rate_limit_logged_5h: bool,
    pub rate_limit_logged_week: bool,
    pub own_pid: u32,
}

impl TrackerState {
    pub fn new() -> Self {
        let ledger = Ledger::open();
        let paused = ledger.settings.paused;
        win_hooks::set_hooks_paused(paused);

        let mut s = Self {
            ledger,
            engine: InkEntropyEngine::new(),
            session_start: Instant::now(),
            session_totals: TokenTotals::default(),
            active_app: "desktop".into(),
            status: if paused { "PAUSED".into() } else { "ACTIVE".into() },
            last_scan_ms: 0.0,
            logs: VecDeque::with_capacity(MAX_LOGS),
            next_log_id: 1,
            recent_tokens: VecDeque::with_capacity(64),
            rate_limit_logged_5h: false,
            rate_limit_logged_week: false,
            own_pid: std::process::id(),
        };
        s.push_log(
            "SYSTEM",
            "kernel",
            "Zero-OCR Ink Entropy Engine initialized · Zero Data Retention active".into(),
            None,
        );
        s
    }

    pub fn push_log(
        &mut self,
        kind: &str,
        app: &str,
        message: String,
        latency_ms: Option<f32>,
    ) {
        if self.logs.len() >= MAX_LOGS {
            self.logs.pop_back();
        }
        let entry = TelemetryLogEntry {
            id: self.next_log_id,
            time: Local::now().format("%H:%M:%S").to_string(),
            kind: kind.to_string(),
            app: app.to_string(),
            message,
            latency_ms,
        };
        self.next_log_id += 1;
        self.logs.push_front(entry);
    }

    pub fn record_tps(&mut self, tokens: u64) {
        if tokens == 0 {
            return;
        }
        let now = Instant::now();
        self.recent_tokens.push_back((now, tokens));
        self.prune_tps(now);
    }

    fn prune_tps(&mut self, now: Instant) {
        while let Some((t, _)) = self.recent_tokens.front() {
            if now.duration_since(*t) > Duration::from_secs(10) {
                self.recent_tokens.pop_front();
            } else {
                break;
            }
        }
    }

    pub fn current_tps(&mut self) -> f64 {
        let now = Instant::now();
        self.prune_tps(now);
        let sum: u64 = self.recent_tokens.iter().map(|(_, n)| *n).sum();
        (sum as f64) / 10.0
    }

    pub fn build_snapshot(&mut self) -> DashboardSnapshot {
        let today = self.ledger.today_totals();
        let quota_5h = self.ledger.quota_5h();
        let quota_week = self.ledger.quota_week();
        let total_reads = today.input_tokens.saturating_add(today.cached_tokens);
        let cache_hit_rate = if total_reads > 0 {
            (today.cached_tokens as f64 / total_reads as f64) * 100.0
        } else {
            0.0
        };

        let context_used = today.billable_tokens();
        let context_limit = self.ledger.settings.context_window.max(1);
        let context_pct = (context_used as f64 / context_limit as f64) * 100.0;

        let effective_status = if self.ledger.settings.paused {
            "PAUSED".to_string()
        } else if (quota_5h.exceeded || quota_week.exceeded) && self.status == "ACTIVE" {
            "RATE_LIMITED".to_string()
        } else {
            self.status.clone()
        };

        DashboardSnapshot {
            status: effective_status,
            boot_uptime_secs: win_hooks::system_boot_uptime_secs(),
            session_uptime_secs: self.session_start.elapsed().as_secs(),
            active_app: self.active_app.clone(),
            today,
            session: self.session_totals.clone(),
            cache_hit_rate,
            tps_current: self.current_tps(),
            quota_5h,
            quota_week,
            context_used,
            context_limit,
            context_pct,
            last_scan_ms: self.last_scan_ms,
            hourly: self.ledger.hourly_today(),
            week_daily: self.ledger.week_daily_sparkline(),
            top_apps: self.ledger.top_apps_today(8),
            logs: self.logs.iter().cloned().collect(),
            settings: self.ledger.settings.clone(),
        }
    }
}

pub fn start_tracker_service(app: AppHandle, state: Arc<Mutex<TrackerState>>) {
    let (tx, rx) = mpsc::channel::<HookEvent>();
    win_hooks::start_windows_hooks(tx);

    std::thread::Builder::new()
        .name("htt-tracker-loop".into())
        .spawn(move || {
            let mut pending_scan_at: Option<Instant> = None;
            let mut pending_scroll_up = false;
            let mut last_scan_done = Instant::now() - Duration::from_secs(5);
            let mut last_emit = Instant::now();
            let mut last_thinking_tick = Instant::now();
            let mut was_reasoning = false;
            let mut was_idle = false;
            let mut dirty = false;

            loop {
                // Drain all pending hook events with low overhead
                while let Ok(ev) = rx.try_recv() {
                    let now = Instant::now();
                    match ev {
                        HookEvent::WindowChanged => {
                            pending_scan_at =
                                Some(now + Duration::from_millis(WINDOW_DEBOUNCE_MS as u64));
                            pending_scroll_up = false;
                        }
                        HookEvent::Scrolled { up } => {
                            pending_scan_at =
                                Some(now + Duration::from_millis(SCROLL_DEBOUNCE_MS as u64));
                            pending_scroll_up = up;
                        }
                    }
                }

                let now = Instant::now();

                // 1. Flush zero-content keyboard counters & tool calls
                let (keys, out_tokens, tools) = win_hooks::drain_keyboard_counters();
                if keys > 0 || out_tokens > 0 || tools > 0 {
                    if let Ok(mut st) = state.lock() {
                        if !st.ledger.settings.paused {
                            if let Some(fg) = win_hooks::get_foreground_app_name(st.own_pid) {
                                st.active_app = fg;
                            }
                            let app_name = st.active_app.clone();
                            let delta = TokenTotals {
                                output_tokens: out_tokens,
                                tool_calls: tools,
                                keystrokes: keys,
                                ..Default::default()
                            };
                            st.ledger.record_delta(&app_name, &delta);
                            st.session_totals.add_assign(&delta);
                            st.record_tps(out_tokens);
                            st.status = "ACTIVE".into();
                            if out_tokens >= 3 {
                                st.push_log(
                                    "OUTPUT",
                                    &app_name,
                                    format!("+{} out ({} keys · ime_est)", out_tokens, keys),
                                    None,
                                );
                            }
                            if tools > 0 {
                                st.push_log(
                                    "TOOL",
                                    &app_name,
                                    format!("+{} tool_call (clipboard/nav shortcut)", tools),
                                    None,
                                );
                            }
                            dirty = true;
                        }
                    }
                }

                // 2. Trigger debounced Zero-OCR Ink Entropy scan if due & cooldown elapsed
                if let Some(due_at) = pending_scan_at {
                    if now >= due_at
                        && now.duration_since(last_scan_done).as_millis() >= SCAN_COOLDOWN_MS
                    {
                        pending_scan_at = None;
                        last_scan_done = now;

                        if let Ok(mut st) = state.lock() {
                            if !st.ledger.settings.paused {
                                let excluded = st.ledger.settings.excluded_apps.clone();
                                let own_pid = st.own_pid;
                                let outcome =
                                    st.engine
                                        .scan_foreground(&excluded, pending_scroll_up, own_pid);

                                if !outcome.app.is_empty() {
                                    st.active_app = outcome.app.clone();
                                }
                                st.last_scan_ms = outcome.elapsed_ms;

                                if !outcome.skipped {
                                    let delta = TokenTotals {
                                        input_tokens: outcome.input_tokens,
                                        cached_tokens: outcome.cached_tokens,
                                        vision_tokens: outcome.vision_tokens,
                                        system_prompt_filtered: outcome.system_lines as u64,
                                        ..Default::default()
                                    };
                                    st.ledger.record_delta(&outcome.app, &delta);
                                    st.session_totals.add_assign(&delta);
                                    st.record_tps(
                                        outcome.input_tokens
                                            + outcome.cached_tokens
                                            + outcome.vision_tokens,
                                    );
                                    st.status = "ACTIVE".into();

                                    if outcome.input_tokens > 0 || outcome.cached_tokens > 0 {
                                        st.push_log(
                                            "INGEST",
                                            &outcome.app,
                                            format!(
                                                "lines={} +{} in (+{} cache)",
                                                outcome.text_lines,
                                                outcome.input_tokens,
                                                outcome.cached_tokens
                                            ),
                                            Some(outcome.elapsed_ms),
                                        );
                                    }
                                    if outcome.vision_tokens > 0 {
                                        st.push_log(
                                            "VISION",
                                            &outcome.app,
                                            format!(
                                                "+{} vision_tokens (multimodal region)",
                                                outcome.vision_tokens
                                            ),
                                            Some(outcome.elapsed_ms),
                                        );
                                    }

                                    // Check 5h / Week rate limit threshold crossings
                                    let q5 = st.ledger.quota_5h();
                                    let qw = st.ledger.quota_week();
                                    if q5.exceeded && !st.rate_limit_logged_5h {
                                        st.rate_limit_logged_5h = true;
                                        st.push_log(
                                            "LIMIT",
                                            "quota",
                                            "HTTP 429 · 5-hour biological quota exhausted".into(),
                                            None,
                                        );
                                    } else if !q5.exceeded {
                                        st.rate_limit_logged_5h = false;
                                    }
                                    if qw.exceeded && !st.rate_limit_logged_week {
                                        st.rate_limit_logged_week = true;
                                        st.push_log(
                                            "LIMIT",
                                            "quota",
                                            "HTTP 429 · Weekly cognitive quota exhausted".into(),
                                            None,
                                        );
                                    } else if !qw.exceeded {
                                        st.rate_limit_logged_week = false;
                                    }

                                    dirty = true;
                                }
                            }
                        }
                    }
                }

                // 3. Biological state machine: ACTIVE -> REASONING (15-60s) -> IDLE (>120s)
                let idle_s = win_hooks::system_idle_secs();
                if let Ok(mut st) = state.lock() {
                    if !st.ledger.settings.paused {
                        if idle_s >= 120 {
                            if !was_idle {
                                was_idle = true;
                                was_reasoning = false;
                                st.status = "IDLE".into();
                                st.push_log(
                                    "STATE",
                                    "monitor",
                                    "idle>=120s -> sleep mode (0 tokens/s)".into(),
                                    None,
                                );
                                dirty = true;
                            }
                        } else if (15..=75).contains(&idle_s) {
                            was_idle = false;
                            if !was_reasoning {
                                was_reasoning = true;
                                st.status = "REASONING".into();
                                let active_name = st.active_app.clone();
                                st.push_log(
                                    "STATE",
                                    &active_name,
                                    "gaze pause detected -> reasoning mode".into(),
                                    None,
                                );
                                dirty = true;
                            }
                            // Gently tick thinking tokens every 4 seconds during active contemplation
                            if now.duration_since(last_thinking_tick) >= Duration::from_secs(4) {
                                last_thinking_tick = now;
                                let app_name = st.active_app.clone();
                                let delta = TokenTotals {
                                    thinking_tokens: 6,
                                    ..Default::default()
                                };
                                st.ledger.record_delta(&app_name, &delta);
                                st.session_totals.add_assign(&delta);
                                dirty = true;
                            }
                        } else if idle_s < 15 {
                            if was_idle || was_reasoning {
                                was_idle = false;
                                was_reasoning = false;
                                st.status = "ACTIVE".into();
                                dirty = true;
                            }
                        }
                    }
                }

                // 4. Throttled emit ONLY if at least one UI window is visible (zero idle WebView cost!)
                let main_visible = app
                    .get_webview_window("main")
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);
                let hud_visible = app
                    .get_webview_window("hud")
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);

                if (main_visible || hud_visible)
                    && ((dirty && now.duration_since(last_emit) >= Duration::from_millis(350))
                        || now.duration_since(last_emit) >= Duration::from_secs(1))
                {
                    if let Ok(mut st) = state.lock() {
                        let snap = st.build_snapshot();
                        let _ = app.emit("telemetry:update", &snap);
                    }
                    last_emit = now;
                    dirty = false;
                }

                std::thread::sleep(Duration::from_millis(220));
            }
        })
        .ok();
}

pub fn apply_settings(
    app: &AppHandle,
    state: &Arc<Mutex<TrackerState>>,
    new_settings: AppSettings,
) -> Result<DashboardSnapshot, String> {
    let prev_autostart = {
        let st = state.lock().map_err(|e| e.to_string())?;
        st.ledger.settings.autostart
    };

    if new_settings.autostart != prev_autostart {
        let _ = win_hooks::set_windows_autostart(new_settings.autostart);
    }

    win_hooks::set_hooks_paused(new_settings.paused);

    if let Some(hud) = app.get_webview_window("hud") {
        if new_settings.hud_visible {
            let _ = hud.show();
        } else {
            let _ = hud.hide();
        }
        let _ = hud.set_ignore_cursor_events(new_settings.hud_click_through);
    }

    let snap = {
        let mut st = state.lock().map_err(|e| e.to_string())?;
        st.ledger.settings = new_settings;
        st.ledger.save_settings();
        if st.ledger.settings.paused {
            st.status = "PAUSED".into();
        } else if st.status == "PAUSED" {
            st.status = "ACTIVE".into();
        }
        st.build_snapshot()
    };

    let _ = app.emit("telemetry:update", &snap);
    Ok(snap)
}

pub fn run_debug_inspection(
    state: &Arc<Mutex<TrackerState>>,
    delay_ms: u64,
) -> Result<DebugInspectionResult, String> {
    if delay_ms > 0 {
        std::thread::sleep(Duration::from_millis(delay_ms.min(5000)));
    }
    let mut st = state.lock().map_err(|e| e.to_string())?;
    let own_pid = st.own_pid;
    st.engine.inspect_foreground_debug(own_pid)
}
