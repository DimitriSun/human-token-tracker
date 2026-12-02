import type {
  AppSettings,
  DashboardSnapshot,
  DebugInspectionResult,
  SummaryStats,
} from "../types/telemetry";

const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error("NOT_IN_TAURI");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export async function getSnapshot(): Promise<DashboardSnapshot> {
  if (!isTauri()) return createPreviewSnapshot();
  return call<DashboardSnapshot>("get_snapshot");
}

export async function updateSettings(settings: AppSettings): Promise<DashboardSnapshot> {
  if (!isTauri()) return { ...createPreviewSnapshot(), settings };
  return call<DashboardSnapshot>("update_settings", { settings });
}

export async function togglePause(): Promise<DashboardSnapshot> {
  return call<DashboardSnapshot>("toggle_pause");
}

export async function toggleHud(): Promise<DashboardSnapshot> {
  return call<DashboardSnapshot>("toggle_hud");
}

export async function setHudClickThrough(enabled: boolean): Promise<DashboardSnapshot> {
  return call<DashboardSnapshot>("set_hud_click_through", { enabled });
}

export async function resetToday(): Promise<DashboardSnapshot> {
  return call<DashboardSnapshot>("reset_today");
}

export async function openMainWindow(): Promise<void> {
  if (!isTauri()) return;
  await call<void>("open_main_window");
}

export async function getSummaryStats(): Promise<SummaryStats> {
  if (!isTauri()) return createPreviewSummary();
  return call<SummaryStats>("get_summary_stats");
}

export async function resetQuotas(
  reset5h: boolean,
  resetWeek: boolean
): Promise<DashboardSnapshot> {
  if (!isTauri()) return createPreviewSnapshot();
  return call<DashboardSnapshot>("reset_quotas", { reset5h, resetWeek });
}

export async function inspectDebugDelayed(delayMs: number): Promise<DebugInspectionResult> {
  return call<DebugInspectionResult>("inspect_debug_delayed", { delayMs });
}

export async function subscribeTelemetry(
  handler: (snap: DashboardSnapshot) => void
): Promise<() => void> {
  if (!isTauri()) {
    return () => {};
  }
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<DashboardSnapshot>("telemetry:update", (ev) => {
    handler(ev.payload);
  });
  return unlisten;
}

export async function startWindowDrag(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().startDragging();
}

function createPreviewSnapshot(): DashboardSnapshot {
  const hourly = Array.from({ length: 24 }, (_, h) => ({
    hour_label: `${String(h).padStart(2, "0")}:00`,
    input_tokens: h >= 9 && h <= 17 ? Math.round(2400 + Math.sin(h) * 1800) : 0,
    cached_tokens: h >= 9 && h <= 17 ? Math.round(1300 + Math.cos(h) * 800) : 0,
    output_tokens: h >= 9 && h <= 17 ? Math.round(420 + (h % 4) * 180) : 0,
    vision_tokens: h >= 9 && h <= 17 ? Math.round(250 + (h % 3) * 120) : 0,
  }));

  return {
    status: "ACTIVE",
    boot_uptime_secs: 16420,
    session_uptime_secs: 7215,
    active_app: "chrome.exe",
    today: {
      input_tokens: 48240,
      cached_tokens: 28910,
      output_tokens: 4120,
      vision_tokens: 2838,
      thinking_tokens: 642,
      tool_calls: 87,
      system_prompt_filtered: 412,
      keystrokes: 14920,
    },
    session: {
      input_tokens: 48240,
      cached_tokens: 28910,
      output_tokens: 4120,
      vision_tokens: 2838,
      thinking_tokens: 642,
      tool_calls: 87,
      system_prompt_filtered: 412,
      keystrokes: 14920,
    },
    cache_hit_rate: 37.5,
    tps_current: 18.4,
    quota_5h: {
      used: 67187,
      limit: 150000,
      pct: 44.8,
      exceeded: false,
      resets_in_secs: 8420,
    },
    quota_week: {
      used: 412800,
      limit: 1200000,
      pct: 34.4,
      exceeded: false,
      resets_in_secs: 281000,
    },
    context_used: 67187,
    context_limit: 128000,
    context_pct: 52.5,
    last_scan_ms: 2.3,
    hourly,
    week_daily: [
      { day_label: "Thu", total_tokens: 52000 },
      { day_label: "Fri", total_tokens: 89000 },
      { day_label: "Sat", total_tokens: 34000 },
      { day_label: "Sun", total_tokens: 41000 },
      { day_label: "Mon", total_tokens: 72000 },
      { day_label: "Tue", total_tokens: 58000 },
      { day_label: "Wed", total_tokens: 67187 },
    ],
    top_apps: [
      { app: "chrome.exe", input_tokens: 24100, cached_tokens: 15200, output_tokens: 1120, vision_tokens: 1900, total_tokens: 42320 },
      { app: "Code.exe", input_tokens: 16800, cached_tokens: 9100, output_tokens: 2240, vision_tokens: 258, total_tokens: 28398 },
      { app: "WeChat.exe", input_tokens: 7340, cached_tokens: 4610, output_tokens: 760, vision_tokens: 680, total_tokens: 13390 },
    ],
    logs: [
      { id: 3, time: "13:52:10", kind: "INGEST", app: "chrome.exe", message: "lines=26 +312 in (+118 cache)", latency_ms: 2.3 },
      { id: 2, time: "13:52:04", kind: "OUTPUT", app: "Code.exe", message: "+14 out (48 keys · ime_est)", latency_ms: null },
      { id: 1, time: "13:51:50", kind: "VISION", app: "chrome.exe", message: "+258 vision_tokens (multimodal region)", latency_ms: 2.1 },
    ],
    settings: {
      limit_5h: 150000,
      limit_week: 1200000,
      context_window: 128000,
      week_mode: "rolling",
      pricing_model: "neon",
      custom_pricing_models: [],
      quota_5h_reset_ts: 0,
      quota_week_reset_ts: 0,
      theme_seed: "antigravity",
      theme_mode: "dark",
      hud_visible: true,
      hud_click_through: false,
      autostart: false,
      power_save_motion: false,
      paused: false,
      excluded_apps: ["cs2.exe", "valorant.exe", "vlc.exe"],
    },
  };
}

function createPreviewSummary(): SummaryStats {
  const daily = Array.from({ length: 14 }, (_, i) => ({
    key: `2026-11-${String(19 + i).padStart(2, "0")}`,
    label: `11/${String(19 + i).padStart(2, "0")}`,
    input_tokens: 30000 + i * 2500,
    cached_tokens: 15000 + i * 1200,
    output_tokens: 3500 + i * 200,
    vision_tokens: 2000,
    thinking_tokens: 500,
    total_tokens: 51000 + i * 3900,
  }));
  return {
    total_all_time: {
      input_tokens: 620000,
      cached_tokens: 310000,
      output_tokens: 54000,
      vision_tokens: 28000,
      thinking_tokens: 9000,
      tool_calls: 1120,
      system_prompt_filtered: 4200,
      keystrokes: 190000,
    },
    active_days: 14,
    avg_daily_tokens: 72928,
    peak_day_date: "2026-12-01",
    peak_day_tokens: 112000,
    daily,
    weekly: daily.slice(0, 12).map((d, i) => ({ ...d, key: `2026-W${38 + i}`, label: `W${38 + i}` })),
    monthly: daily.slice(0, 12).map((d, i) => ({ ...d, key: `2026-${i + 1}`, label: `${String(i + 1).padStart(2, "0")}月` })),
    heatmap: Array.from({ length: 182 }, (_, i) => ({
      date: `Day ${i + 1}`,
      total_tokens: i > 155 ? ((i * 7919) % 110000) : 0,
      input_tokens: 20000,
      cached_tokens: 10000,
      output_tokens: 2500,
      level: i > 155 ? ((i % 4) + 1) : 0,
    })),
  };
}
