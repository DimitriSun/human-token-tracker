use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomPricingModel {
    pub id: String,
    pub label: String,
    pub input_per_1m: f64,
    pub cached_per_1m: f64,
    pub output_per_1m: f64,
    pub vision_per_1m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub limit_5h: u64,
    pub limit_week: u64,
    pub context_window: u64,
    pub week_mode: String, // "rolling" | "calendar"
    pub pricing_model: String,
    pub custom_pricing_models: Vec<CustomPricingModel>,
    pub quota_5h_reset_ts: i64,
    pub quota_week_reset_ts: i64,
    pub theme_seed: String, // "cyan" | "blue" | "amber" | "emerald"
    pub theme_mode: String, // "dark" | "light"
    pub hud_visible: bool,
    pub hud_click_through: bool,
    pub autostart: bool,
    pub power_save_motion: bool,
    pub paused: bool,
    pub excluded_apps: Vec<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            limit_5h: 150_000,
            limit_week: 1_200_000,
            context_window: 128_000,
            week_mode: "rolling".to_string(),
            pricing_model: "neon".to_string(),
            custom_pricing_models: Vec::new(),
            quota_5h_reset_ts: 0,
            quota_week_reset_ts: 0,
            theme_seed: "antigravity".to_string(),
            theme_mode: "dark".to_string(),
            hud_visible: true,
            hud_click_through: false,
            autostart: false,
            power_save_motion: false,
            paused: false,
            excluded_apps: vec![
                "cs2.exe".into(),
                "valorant.exe".into(),
                "league of legends.exe".into(),
                "genshinimpact.exe".into(),
                "starrail.exe".into(),
                "dota2.exe".into(),
                "eldenring.exe".into(),
                "cyberpunk2077.exe".into(),
                "vlc.exe".into(),
                "potplayermini64.exe".into(),
                "mpv.exe".into(),
            ],
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct TokenTotals {
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub output_tokens: u64,
    pub vision_tokens: u64,
    pub thinking_tokens: u64,
    pub tool_calls: u64,
    pub system_prompt_filtered: u64,
    pub keystrokes: u64,
}

impl TokenTotals {
    pub fn add_assign(&mut self, other: &TokenTotals) {
        self.input_tokens = self.input_tokens.saturating_add(other.input_tokens);
        self.cached_tokens = self.cached_tokens.saturating_add(other.cached_tokens);
        self.output_tokens = self.output_tokens.saturating_add(other.output_tokens);
        self.vision_tokens = self.vision_tokens.saturating_add(other.vision_tokens);
        self.thinking_tokens = self.thinking_tokens.saturating_add(other.thinking_tokens);
        self.tool_calls = self.tool_calls.saturating_add(other.tool_calls);
        self.system_prompt_filtered = self
            .system_prompt_filtered
            .saturating_add(other.system_prompt_filtered);
        self.keystrokes = self.keystrokes.saturating_add(other.keystrokes);
    }

    /// Billable biological load counted against 5h / Week / Context quotas
    pub fn billable_tokens(&self) -> u64 {
        self.input_tokens
            .saturating_add(self.cached_tokens / 4) // Cached reads cost 25% brain energy
            .saturating_add(self.output_tokens.saturating_mul(2)) // Output takes 2x brain power
            .saturating_add(self.vision_tokens)
            .saturating_add(self.thinking_tokens)
    }

    pub fn raw_total_tokens(&self) -> u64 {
        self.input_tokens
            .saturating_add(self.cached_tokens)
            .saturating_add(self.output_tokens)
            .saturating_add(self.vision_tokens)
            .saturating_add(self.thinking_tokens)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MinuteBucket {
    pub minute_ts: i64,
    pub app: String,
    pub totals: TokenTotals,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuotaStatus {
    pub used: u64,
    pub limit: u64,
    pub pct: f64,
    pub exceeded: bool,
    pub resets_in_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HourlyPoint {
    pub hour_label: String,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub output_tokens: u64,
    pub vision_tokens: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyPoint {
    pub day_label: String,
    pub total_tokens: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppUsageItem {
    pub app: String,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub output_tokens: u64,
    pub vision_tokens: u64,
    pub total_tokens: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetryLogEntry {
    pub id: u64,
    pub time: String,
    pub kind: String,
    pub app: String,
    pub message: String,
    pub latency_ms: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardSnapshot {
    pub status: String,
    pub boot_uptime_secs: u64,
    pub session_uptime_secs: u64,
    pub active_app: String,
    pub today: TokenTotals,
    pub session: TokenTotals,
    pub cache_hit_rate: f64,
    pub tps_current: f64,
    pub quota_5h: QuotaStatus,
    pub quota_week: QuotaStatus,
    pub context_used: u64,
    pub context_limit: u64,
    pub context_pct: f64,
    pub last_scan_ms: f32,
    pub hourly: Vec<HourlyPoint>,
    pub week_daily: Vec<DailyPoint>,
    pub top_apps: Vec<AppUsageItem>,
    pub logs: Vec<TelemetryLogEntry>,
    pub settings: AppSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DebugBand {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
    pub kind: String, // "input" | "cache" | "system" | "vision"
    pub est_tokens: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DebugInspectionResult {
    pub app: String,
    pub width: u32,
    pub height: u32,
    pub dpi: u32,
    pub elapsed_ms: f32,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub vision_tokens: u64,
    pub system_lines: u32,
    pub bands: Vec<DebugBand>,
    pub edge_map_base64: String,
    pub edge_map_w: u32,
    pub edge_map_h: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SummaryPeriod {
    pub key: String,
    pub label: String,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub output_tokens: u64,
    pub vision_tokens: u64,
    pub thinking_tokens: u64,
    pub total_tokens: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeatmapCell {
    pub date: String, // YYYY-MM-DD
    pub total_tokens: u64,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub output_tokens: u64,
    pub level: u8, // 0..=4
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SummaryStats {
    pub total_all_time: TokenTotals,
    pub active_days: u32,
    pub avg_daily_tokens: u64,
    pub peak_day_date: String,
    pub peak_day_tokens: u64,
    pub daily: Vec<SummaryPeriod>,
    pub weekly: Vec<SummaryPeriod>,
    pub monthly: Vec<SummaryPeriod>,
    pub heatmap: Vec<HeatmapCell>,
}
