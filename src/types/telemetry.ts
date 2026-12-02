export type ThemeSeed = "default" | "codex" | "claude" | "antigravity";
export type ThemeMode = "dark" | "light";
export type PricingModelId = string;
export type WeekMode = "rolling" | "calendar";
export type CarbonStatus = "ACTIVE" | "REASONING" | "IDLE" | "PAUSED" | "RATE_LIMITED";

export interface CustomPricingModel {
  id: string;
  label: string;
  input_per_1m: number;
  cached_per_1m: number;
  output_per_1m: number;
  vision_per_1m: number;
}

export interface AppSettings {
  limit_5h: number;
  limit_week: number;
  context_window: number;
  week_mode: WeekMode;
  pricing_model: PricingModelId;
  custom_pricing_models: CustomPricingModel[];
  quota_5h_reset_ts: number;
  quota_week_reset_ts: number;
  theme_seed: ThemeSeed;
  theme_mode: ThemeMode;
  hud_visible: boolean;
  hud_click_through: boolean;
  autostart: boolean;
  power_save_motion: boolean;
  paused: boolean;
  excluded_apps: string[];
}

export interface TokenTotals {
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  vision_tokens: number;
  thinking_tokens: number;
  tool_calls: number;
  system_prompt_filtered: number;
  keystrokes: number;
}

export interface QuotaStatus {
  used: number;
  limit: number;
  pct: number;
  exceeded: boolean;
  resets_in_secs: number;
}

export interface HourlyPoint {
  hour_label: string;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  vision_tokens: number;
}

export interface DailyPoint {
  day_label: string;
  total_tokens: number;
}

export interface AppUsageItem {
  app: string;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  vision_tokens: number;
  total_tokens: number;
}

export interface TelemetryLogEntry {
  id: number;
  time: string;
  kind: "INGEST" | "OUTPUT" | "VISION" | "STATE" | "TOOL" | "LIMIT" | "SYSTEM" | "MANUAL" | string;
  app: string;
  message: string;
  latency_ms: number | null;
}

export interface DashboardSnapshot {
  status: CarbonStatus;
  boot_uptime_secs: number;
  session_uptime_secs: number;
  active_app: string;
  today: TokenTotals;
  session: TokenTotals;
  cache_hit_rate: number;
  tps_current: number;
  quota_5h: QuotaStatus;
  quota_week: QuotaStatus;
  context_used: number;
  context_limit: number;
  context_pct: number;
  last_scan_ms: number;
  hourly: HourlyPoint[];
  week_daily: DailyPoint[];
  top_apps: AppUsageItem[];
  logs: TelemetryLogEntry[];
  settings: AppSettings;
}

export interface DebugBand {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "input" | "cache" | "system" | "vision";
  est_tokens: number;
}

export interface DebugInspectionResult {
  app: string;
  width: number;
  height: number;
  dpi: number;
  elapsed_ms: number;
  input_tokens: number;
  cached_tokens: number;
  vision_tokens: number;
  system_lines: number;
  bands: DebugBand[];
  edge_map_base64: string;
  edge_map_w: number;
  edge_map_h: number;
}

export interface SummaryPeriod {
  key: string;
  label: string;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  vision_tokens: number;
  thinking_tokens: number;
  total_tokens: number;
}

export interface HeatmapCell {
  date: string;
  total_tokens: number;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  level: number;
}

export interface SummaryStats {
  total_all_time: TokenTotals;
  active_days: number;
  avg_daily_tokens: number;
  peak_day_date: string;
  peak_day_tokens: number;
  daily: SummaryPeriod[];
  weekly: SummaryPeriod[];
  monthly: SummaryPeriod[];
  heatmap: HeatmapCell[];
}
