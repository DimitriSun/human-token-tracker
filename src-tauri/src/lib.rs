mod ink_engine;
mod models;
mod storage;
mod tracker;
mod win_hooks;

use models::{
    AppSettings, DashboardSnapshot, DebugInspectionResult, SummaryStats,
};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tracker::TrackerState;

struct SharedTracker(Arc<Mutex<TrackerState>>);

#[tauri::command]
fn get_snapshot(shared: State<'_, SharedTracker>) -> Result<DashboardSnapshot, String> {
    let mut st = shared.0.lock().map_err(|e| e.to_string())?;
    Ok(st.build_snapshot())
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    shared: State<'_, SharedTracker>,
    settings: AppSettings,
) -> Result<DashboardSnapshot, String> {
    tracker::apply_settings(&app, &shared.0, settings)
}

#[tauri::command]
fn toggle_pause(
    app: AppHandle,
    shared: State<'_, SharedTracker>,
) -> Result<DashboardSnapshot, String> {
    let mut next = {
        let st = shared.0.lock().map_err(|e| e.to_string())?;
        st.ledger.settings.clone()
    };
    next.paused = !next.paused;
    tracker::apply_settings(&app, &shared.0, next)
}

#[tauri::command]
fn toggle_hud(
    app: AppHandle,
    shared: State<'_, SharedTracker>,
) -> Result<DashboardSnapshot, String> {
    let mut next = {
        let st = shared.0.lock().map_err(|e| e.to_string())?;
        st.ledger.settings.clone()
    };
    next.hud_visible = !next.hud_visible;
    tracker::apply_settings(&app, &shared.0, next)
}

#[tauri::command]
fn set_hud_click_through(
    app: AppHandle,
    shared: State<'_, SharedTracker>,
    enabled: bool,
) -> Result<DashboardSnapshot, String> {
    let mut next = {
        let st = shared.0.lock().map_err(|e| e.to_string())?;
        st.ledger.settings.clone()
    };
    next.hud_click_through = enabled;
    tracker::apply_settings(&app, &shared.0, next)
}

#[tauri::command]
fn reset_today(
    app: AppHandle,
    shared: State<'_, SharedTracker>,
) -> Result<DashboardSnapshot, String> {
    let snap = {
        let mut st = shared.0.lock().map_err(|e| e.to_string())?;
        st.ledger.clear_today();
        st.engine.reset_daily_cache();
        st.session_totals = Default::default();
        st.rate_limit_logged_5h = false;
        st.rate_limit_logged_week = false;
        st.push_log("SYSTEM", "ledger", "Today's context & cache cleared".into(), None);
        st.build_snapshot()
    };
    let _ = app.emit("telemetry:update", &snap);
    Ok(snap)
}

#[tauri::command]
fn open_main_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn get_data_dir(shared: State<'_, SharedTracker>) -> Result<String, String> {
    let st = shared.0.lock().map_err(|e| e.to_string())?;
    Ok(st.ledger.data_dir().to_string_lossy().to_string())
}

#[tauri::command]
fn get_summary_stats(shared: State<'_, SharedTracker>) -> Result<SummaryStats, String> {
    let st = shared.0.lock().map_err(|e| e.to_string())?;
    Ok(st.ledger.summary_stats())
}

#[tauri::command]
fn reset_quotas(
    app: AppHandle,
    shared: State<'_, SharedTracker>,
    reset_5h: bool,
    reset_week: bool,
) -> Result<DashboardSnapshot, String> {
    let snap = {
        let mut st = shared.0.lock().map_err(|e| e.to_string())?;
        // Set reset timestamp to the start of the NEXT minute so current-minute buckets before the
        // reset don't leak back in, while preserving all historical statistics & heatmaps intact.
        let now = chrono::Utc::now().timestamp();
        let next_minute_ts = ((now / 60) + 1) * 60;
        if reset_5h {
            st.ledger.settings.quota_5h_reset_ts = next_minute_ts;
            st.rate_limit_logged_5h = false;
        }
        if reset_week {
            st.ledger.settings.quota_week_reset_ts = next_minute_ts;
            st.rate_limit_logged_week = false;
        }
        st.ledger.save_settings();

        let target = match (reset_5h, reset_week) {
            (true, true) => "5h Limit & Week Limit",
            (true, false) => "5h Limit",
            (false, true) => "Week Limit",
            _ => "none",
        };
        st.push_log("SYSTEM", "quota", format!("Manual quota reset executed -> {}", target), None);
        if st.status == "RATE_LIMITED" {
            st.status = "ACTIVE".into();
        }
        st.build_snapshot()
    };
    let _ = app.emit("telemetry:update", &snap);
    Ok(snap)
}

#[tauri::command]
async fn inspect_debug_delayed(
    shared: State<'_, SharedTracker>,
    delay_ms: u64,
) -> Result<DebugInspectionResult, String> {
    let arc = shared.0.clone();
    tauri::async_runtime::spawn_blocking(move || tracker::run_debug_inspection(&arc, delay_ms))
        .await
        .map_err(|e| e.to_string())?
}

fn setup_tray(app: &AppHandle, shared_arc: Arc<Mutex<TrackerState>>) -> tauri::Result<()> {
    let show_i = MenuItem::with_id(app, "show", "打开控制台 Console", true, None::<&str>)?;
    let hud_i = MenuItem::with_id(app, "hud", "切换 Mini HUD 浮窗", true, None::<&str>)?;
    let pause_i = MenuItem::with_id(app, "pause", "暂停 / 继续追踪", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "退出 Human Token Tracker", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_i, &hud_i, &pause_i, &quit_i])?;

    let tray_icon = tauri::include_image!("icons/128x128.png");
    let arc_menu = shared_arc.clone();
    TrayIconBuilder::new()
        .icon(tray_icon)
        .tooltip("Human Token Tracker · Zero-OCR Telemetry")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app_handle, event| match event.id.as_ref() {
            "show" => {
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
            "hud" => {
                let mut next = {
                    let Ok(st) = arc_menu.lock() else { return };
                    st.ledger.settings.clone()
                };
                next.hud_visible = !next.hud_visible;
                let _ = tracker::apply_settings(app_handle, &arc_menu, next);
            }
            "pause" => {
                let mut next = {
                    let Ok(st) = arc_menu.lock() else { return };
                    st.ledger.settings.clone()
                };
                next.paused = !next.paused;
                let _ = tracker::apply_settings(app_handle, &arc_menu, next);
            }
            "quit" => {
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app_handle = tray.app_handle();
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        })
        .build(app)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared_arc = Arc::new(Mutex::new(TrackerState::new()));

    tauri::Builder::default()
        .manage(SharedTracker(shared_arc.clone()))
        .setup(move |app| {
            let handle = app.handle().clone();
            let _ = setup_tray(&handle, shared_arc.clone());

            // Position & show HUD according to saved settings
            let (hud_visible, hud_click_through) = {
                let st = shared_arc.lock().unwrap();
                (
                    st.ledger.settings.hud_visible,
                    st.ledger.settings.hud_click_through,
                )
            };
            if let Some(hud) = app.get_webview_window("hud") {
                if let Ok(Some(monitor)) = hud.current_monitor() {
                    let size = monitor.size();
                    let scale = monitor.scale_factor();
                    let x = ((size.width as f64 / scale) - 384.0).max(24.0);
                    let y = ((size.height as f64 / scale) - 96.0).max(24.0);
                    let _ = hud.set_position(tauri::LogicalPosition::new(x, y));
                }
                let _ = hud.set_ignore_cursor_events(hud_click_through);
                if hud_visible {
                    let _ = hud.show();
                }
            }

            // Hide main window to tray on close (keeps background tracking alive at ~0% UI cost)
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.set_icon(tauri::include_image!("icons/128x128.png"));
                let win_clone = main_win.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                });
            }

            tracker::start_tracker_service(handle, shared_arc.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            update_settings,
            toggle_pause,
            toggle_hud,
            set_hud_click_through,
            reset_today,
            open_main_window,
            get_data_dir,
            get_summary_stats,
            reset_quotas,
            inspect_debug_delayed,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Human Token Tracker");
}
