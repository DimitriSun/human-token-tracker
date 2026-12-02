use crate::models::{
    AppSettings, AppUsageItem, DailyPoint, HeatmapCell, HourlyPoint, MinuteBucket, QuotaStatus,
    SummaryPeriod, SummaryStats, TokenTotals,
};
use chrono::{Datelike, Duration, Local, NaiveDate, TimeZone, Timelike, Utc};
use std::collections::{BTreeMap, HashMap};
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;

/// Ultra-lightweight local ledger backed by atomic settings JSON + append-only minute-bucket WAL.
/// Keeps up to 35 days of minute-granularity data in memory (<1MB RAM) for sub-millisecond
/// rolling 5h limit & 7d week limit queries with zero SQLite C-library bloat.
pub struct Ledger {
    data_dir: PathBuf,
    settings_path: PathBuf,
    wal_path: PathBuf,
    /// Key: (minute_ts_utc, app_name) -> aggregated totals
    buckets: BTreeMap<(i64, String), TokenTotals>,
    pub settings: AppSettings,
    pending_wal_writes: usize,
}

impl Ledger {
    pub fn open() -> Self {
        let base = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        let data_dir = base.join("HumanTokenTracker");
        let _ = fs::create_dir_all(&data_dir);

        let settings_path = data_dir.join("settings.json");
        let wal_path = data_dir.join("ledger_buckets.jsonl");

        let settings = fs::read_to_string(&settings_path)
            .ok()
            .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
            .unwrap_or_default();

        let mut ledger = Self {
            data_dir,
            settings_path,
            wal_path,
            buckets: BTreeMap::new(),
            settings,
            pending_wal_writes: 0,
        };
        ledger.load_wal();
        ledger.prune_and_compact_if_needed(true);
        ledger
    }

    pub fn data_dir(&self) -> &PathBuf {
        &self.data_dir
    }

    fn load_wal(&mut self) {
        let Ok(file) = File::open(&self.wal_path) else {
            return;
        };
        let reader = BufReader::new(file);
        let cutoff = Utc::now().timestamp() - 370 * 86_400;
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(bucket) = serde_json::from_str::<MinuteBucket>(trimmed) {
                if bucket.minute_ts >= cutoff {
                    let entry = self
                        .buckets
                        .entry((bucket.minute_ts, bucket.app))
                        .or_default();
                    entry.add_assign(&bucket.totals);
                }
            }
        }
    }

    pub fn save_settings(&self) {
        let tmp = self.data_dir.join("settings.json.tmp");
        if let Ok(json) = serde_json::to_string_pretty(&self.settings) {
            if fs::write(&tmp, &json).is_ok() {
                if fs::rename(&tmp, &self.settings_path).is_err() {
                    let _ = fs::write(&self.settings_path, &json);
                    let _ = fs::remove_file(&tmp);
                }
            }
        }
    }

    pub fn record_delta(&mut self, app: &str, delta: &TokenTotals) {
        if delta.raw_total_tokens() == 0
            && delta.tool_calls == 0
            && delta.system_prompt_filtered == 0
            && delta.keystrokes == 0
        {
            return;
        }
        let now = Utc::now().timestamp();
        let minute_ts = (now / 60) * 60;
        let clean_app = if app.is_empty() {
            "unknown.exe".to_string()
        } else {
            app.to_string()
        };

        let entry = self
            .buckets
            .entry((minute_ts, clean_app.clone()))
            .or_default();
        entry.add_assign(delta);

        // Append single delta line to WAL
        let wal_entry = MinuteBucket {
            minute_ts,
            app: clean_app,
            totals: delta.clone(),
        };
        if let Ok(line) = serde_json::to_string(&wal_entry) {
            if let Ok(mut file) = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&self.wal_path)
            {
                let _ = writeln!(file, "{}", line);
            }
        }

        self.pending_wal_writes += 1;
        if self.pending_wal_writes >= 400 {
            self.prune_and_compact_if_needed(false);
            self.pending_wal_writes = 0;
        }
    }

    pub fn prune_and_compact_if_needed(&mut self, force: bool) {
        let now_ts = Utc::now().timestamp();
        let cutoff = now_ts - 370 * 86_400;
        let rollup_cutoff = now_ts - 14 * 86_400;
        let old_len = self.buckets.len();
        self.buckets.retain(|(ts, _), _| *ts >= cutoff);

        // Roll up minute buckets older than 14 days into daily buckets so a full year of
        // history stays tiny (~30KB) while recent 14 days keep exact minute precision.
        let old_keys: Vec<(i64, String)> = self
            .buckets
            .keys()
            .filter(|(ts, _)| *ts < rollup_cutoff && (*ts % 86_400) != 0)
            .cloned()
            .collect();
        for key in old_keys {
            if let Some(val) = self.buckets.remove(&key) {
                let day_ts = (key.0 / 86_400) * 86_400;
                self.buckets
                    .entry((day_ts, "daily_archive".to_string()))
                    .or_default()
                    .add_assign(&val);
            }
        }

        let wal_size = fs::metadata(&self.wal_path).map(|m| m.len()).unwrap_or(0);
        if force || old_len != self.buckets.len() || wal_size > 256 * 1024 {
            let tmp = self.data_dir.join("ledger_buckets.jsonl.tmp");
            if let Ok(mut file) = File::create(&tmp) {
                for ((minute_ts, app), totals) in &self.buckets {
                    let row = MinuteBucket {
                        minute_ts: *minute_ts,
                        app: app.clone(),
                        totals: totals.clone(),
                    };
                    if let Ok(line) = serde_json::to_string(&row) {
                        let _ = writeln!(file, "{}", line);
                    }
                }
                let _ = file.flush();
                let _ = fs::rename(&tmp, &self.wal_path);
            }
        }
    }

    pub fn clear_today(&mut self) {
        let today_start = local_day_start_utc(0);
        self.buckets.retain(|(ts, _), _| *ts < today_start);
        self.prune_and_compact_if_needed(true);
    }

    pub fn today_totals(&self) -> TokenTotals {
        let start = local_day_start_utc(0);
        let mut total = TokenTotals::default();
        for ((ts, _), val) in self.buckets.range((start, String::new())..) {
            if *ts >= start {
                total.add_assign(val);
            }
        }
        total
    }

    pub fn quota_5h(&self) -> QuotaStatus {
        let now = Utc::now().timestamp();
        let window_secs: i64 = 5 * 3600;
        let window_start = now - window_secs;
        let start = window_start.max(self.settings.quota_5h_reset_ts);
        let mut used: u64 = 0;
        let mut oldest_ts: Option<i64> = None;

        for ((ts, _), val) in self.buckets.range((start, String::new())..) {
            let b = val.billable_tokens();
            if b > 0 {
                if oldest_ts.is_none() {
                    oldest_ts = Some(*ts);
                }
                used = used.saturating_add(b);
            }
        }

        let limit = self.settings.limit_5h.max(1);
        let pct = (used as f64 / limit as f64) * 100.0;
        let resets_in_secs = match oldest_ts {
            Some(ts) => ((ts + window_secs) - now).max(0) as u64,
            None => 0,
        };

        QuotaStatus {
            used,
            limit,
            pct,
            exceeded: used >= limit,
            resets_in_secs,
        }
    }

    pub fn quota_week(&self) -> QuotaStatus {
        let now_utc = Utc::now();
        let now_ts = now_utc.timestamp();

        let (base_start_ts, reset_secs) = if self.settings.week_mode == "calendar" {
            let local_now = Local::now();
            let days_since_monday = local_now.weekday().num_days_from_monday() as i64;
            let monday_start = local_day_start_utc(-days_since_monday);
            let next_monday = monday_start + 7 * 86_400;
            (monday_start, (next_monday - now_ts).max(0) as u64)
        } else {
            let window_secs: i64 = 7 * 86_400;
            let start = (now_ts - window_secs).max(self.settings.quota_week_reset_ts);
            let mut oldest: Option<i64> = None;
            for ((ts, _), val) in self.buckets.range((start, String::new())..) {
                if val.billable_tokens() > 0 {
                    oldest = Some(*ts);
                    break;
                }
            }
            let r = match oldest {
                Some(ts) => ((ts + window_secs) - now_ts).max(0) as u64,
                None => 0,
            };
            (start, r)
        };

        let start_ts = base_start_ts.max(self.settings.quota_week_reset_ts);
        let mut used: u64 = 0;
        for ((_, _), val) in self.buckets.range((start_ts, String::new())..) {
            used = used.saturating_add(val.billable_tokens());
        }

        let limit = self.settings.limit_week.max(1);
        let pct = (used as f64 / limit as f64) * 100.0;

        QuotaStatus {
            used,
            limit,
            pct,
            exceeded: used >= limit,
            resets_in_secs: reset_secs,
        }
    }

    pub fn hourly_today(&self) -> Vec<HourlyPoint> {
        let start = local_day_start_utc(0);
        let mut by_hour: Vec<(u64, u64, u64, u64)> = vec![(0, 0, 0, 0); 24];

        for ((ts, _), val) in self.buckets.range((start, String::new())..) {
            if let Some(dt) = Local.timestamp_opt(*ts, 0).single() {
                let h = dt.hour() as usize;
                if h < 24 {
                    by_hour[h].0 = by_hour[h].0.saturating_add(val.input_tokens);
                    by_hour[h].1 = by_hour[h].1.saturating_add(val.cached_tokens);
                    by_hour[h].2 = by_hour[h].2.saturating_add(val.output_tokens);
                    by_hour[h].3 = by_hour[h].3.saturating_add(val.vision_tokens);
                }
            }
        }

        by_hour
            .into_iter()
            .enumerate()
            .map(|(h, (i, c, o, v))| HourlyPoint {
                hour_label: format!("{:02}:00", h),
                input_tokens: i,
                cached_tokens: c,
                output_tokens: o,
                vision_tokens: v,
            })
            .collect()
    }

    pub fn week_daily_sparkline(&self) -> Vec<DailyPoint> {
        let mut points = Vec::with_capacity(7);
        for offset in (-6..=0).rev().rev() {
            // -6 ..= 0 in chronological order
            let day_start = local_day_start_utc(offset);
            let day_end = local_day_start_utc(offset + 1);
            let mut sum = 0u64;
            for ((ts, _), val) in self
                .buckets
                .range((day_start, String::new())..(day_end, String::new()))
            {
                if *ts >= day_start && *ts < day_end {
                    sum = sum.saturating_add(val.billable_tokens());
                }
            }
            let label = Local
                .timestamp_opt(day_start + 3600, 0)
                .single()
                .map(|d| d.format("%a").to_string())
                .unwrap_or_else(|| "Day".into());
            points.push(DailyPoint {
                day_label: label,
                total_tokens: sum,
            });
        }
        points
    }

    pub fn top_apps_today(&self, limit: usize) -> Vec<AppUsageItem> {
        let start = local_day_start_utc(0);
        let mut map: HashMap<String, TokenTotals> = HashMap::new();

        for ((_, app), val) in self.buckets.range((start, String::new())..) {
            map.entry(app.clone()).or_default().add_assign(val);
        }

        let mut items: Vec<AppUsageItem> = map
            .into_iter()
            .map(|(app, t)| AppUsageItem {
                app,
                input_tokens: t.input_tokens,
                cached_tokens: t.cached_tokens,
                output_tokens: t.output_tokens,
                vision_tokens: t.vision_tokens,
                total_tokens: t.raw_total_tokens(),
            })
            .filter(|item| item.total_tokens > 0)
            .collect();

        items.sort_by(|a, b| b.total_tokens.cmp(&a.total_tokens));
        items.truncate(limit);
        items
    }

    pub fn summary_stats(&self) -> SummaryStats {
        let mut by_day: BTreeMap<NaiveDate, TokenTotals> = BTreeMap::new();
        let mut total_all_time = TokenTotals::default();

        for ((ts, _), val) in &self.buckets {
            if let Some(dt) = Local.timestamp_opt(*ts, 0).single() {
                let d = dt.date_naive();
                by_day.entry(d).or_default().add_assign(val);
            }
            total_all_time.add_assign(val);
        }

        let today = Local::now().date_naive();

        // 1. Daily summary: last 14 days
        let mut daily = Vec::with_capacity(14);
        for offset in -13..=0 {
            let d = today + Duration::days(offset);
            let t = by_day.get(&d).cloned().unwrap_or_default();
            daily.push(SummaryPeriod {
                key: d.format("%Y-%m-%d").to_string(),
                label: d.format("%m/%d").to_string(),
                input_tokens: t.input_tokens,
                cached_tokens: t.cached_tokens,
                output_tokens: t.output_tokens,
                vision_tokens: t.vision_tokens,
                thinking_tokens: t.thinking_tokens,
                total_tokens: t.raw_total_tokens(),
            });
        }

        // 2. Weekly summary: last 12 ISO weeks (Monday-based)
        let days_from_mon = today.weekday().num_days_from_monday() as i64;
        let this_monday = today - Duration::days(days_from_mon);
        let mut weekly = Vec::with_capacity(12);
        for w_off in -11..=0 {
            let week_start = this_monday + Duration::days(w_off * 7);
            let week_end = week_start + Duration::days(6);
            let mut sum = TokenTotals::default();
            for (d, val) in by_day.range(week_start..=week_end) {
                if *d >= week_start && *d <= week_end {
                    sum.add_assign(val);
                }
            }
            let iso = week_start.iso_week();
            weekly.push(SummaryPeriod {
                key: format!("{}-W{:02}", iso.year(), iso.week()),
                label: format!("W{:02}", iso.week()),
                input_tokens: sum.input_tokens,
                cached_tokens: sum.cached_tokens,
                output_tokens: sum.output_tokens,
                vision_tokens: sum.vision_tokens,
                thinking_tokens: sum.thinking_tokens,
                total_tokens: sum.raw_total_tokens(),
            });
        }

        // 3. Monthly summary: last 12 calendar months
        let mut monthly = Vec::with_capacity(12);
        let cur_year = today.year();
        let cur_month = today.month() as i32;
        for m_off in -11..=0 {
            let total_m = cur_year * 12 + (cur_month - 1) + m_off;
            let y = total_m.div_euclid(12);
            let m = (total_m.rem_euclid(12) + 1) as u32;
            let mut sum = TokenTotals::default();
            for (d, val) in &by_day {
                if d.year() == y && d.month() == m {
                    sum.add_assign(val);
                }
            }
            monthly.push(SummaryPeriod {
                key: format!("{}-{:02}", y, m),
                label: format!("{:02}月", m),
                input_tokens: sum.input_tokens,
                cached_tokens: sum.cached_tokens,
                output_tokens: sum.output_tokens,
                vision_tokens: sum.vision_tokens,
                thinking_tokens: sum.thinking_tokens,
                total_tokens: sum.raw_total_tokens(),
            });
        }

        // 4. Heatmap: 26 weeks (182 days aligned to Sunday/Monday grid ending this week)
        let heatmap_start = this_monday - Duration::days(25 * 7);
        let heatmap_days = (today - heatmap_start).num_days().max(0) + 1;
        let mut raw_cells: Vec<(NaiveDate, TokenTotals)> = Vec::with_capacity(heatmap_days as usize);
        let mut max_day_tokens = 0u64;
        let mut active_days = 0u32;
        let mut peak_day_date = String::from("—");
        let mut peak_day_tokens = 0u64;

        for (d, val) in &by_day {
            let tot = val.raw_total_tokens();
            if tot > 0 {
                active_days += 1;
                if tot > peak_day_tokens {
                    peak_day_tokens = tot;
                    peak_day_date = d.format("%Y-%m-%d").to_string();
                }
            }
        }

        for i in 0..heatmap_days {
            let d = heatmap_start + Duration::days(i);
            let t = by_day.get(&d).cloned().unwrap_or_default();
            let tot = t.raw_total_tokens();
            if tot > max_day_tokens {
                max_day_tokens = tot;
            }
            raw_cells.push((d, t));
        }

        // Use a sensible baseline scale so low early usage still shows subtle gradations
        let scale_max = max_day_tokens.max(40_000) as f64;
        let heatmap: Vec<HeatmapCell> = raw_cells
            .into_iter()
            .map(|(d, t)| {
                let tot = t.raw_total_tokens();
                let level = if tot == 0 {
                    0
                } else {
                    let r = tot as f64 / scale_max;
                    if r < 0.22 {
                        1
                    } else if r < 0.48 {
                        2
                    } else if r < 0.78 {
                        3
                    } else {
                        4
                    }
                };
                HeatmapCell {
                    date: d.format("%Y-%m-%d").to_string(),
                    total_tokens: tot,
                    input_tokens: t.input_tokens,
                    cached_tokens: t.cached_tokens,
                    output_tokens: t.output_tokens,
                    level,
                }
            })
            .collect();

        let avg_daily_tokens = if active_days > 0 {
            total_all_time.raw_total_tokens() / (active_days as u64)
        } else {
            0
        };

        SummaryStats {
            total_all_time,
            active_days,
            avg_daily_tokens,
            peak_day_date,
            peak_day_tokens,
            daily,
            weekly,
            monthly,
            heatmap,
        }
    }
}

fn local_day_start_utc(day_offset: i64) -> i64 {
    let now = Local::now();
    let date = now.date_naive() + Duration::days(day_offset);
    let naive_midnight = date.and_hms_opt(0, 0, 0).unwrap();
        Local
        .from_local_datetime(&naive_midnight)
        .earliest()
        .map(|dt| dt.timestamp())
        .unwrap_or_else(|| Utc::now().timestamp() + day_offset * 86_400)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::CustomPricingModel;

    #[test]
    fn custom_pricing_models_persist_and_reload() {
        let dir = std::env::temp_dir().join(format!("htt_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let settings_path = dir.join("settings.json");

        let mut settings = AppSettings::default();
        settings.custom_pricing_models.push(CustomPricingModel {
            id: "custom-1".into(),
            label: "MyModel 1.0".into(),
            input_per_1m: 1.5,
            cached_per_1m: 0.15,
            output_per_1m: 6.0,
            vision_per_1m: 1.5,
        });
        settings.pricing_model = "custom-1".into();

        let json = serde_json::to_string_pretty(&settings).unwrap();
        fs::write(&settings_path, &json).unwrap();
        let reloaded: AppSettings =
            serde_json::from_str(&fs::read_to_string(&settings_path).unwrap()).unwrap();

        assert_eq!(reloaded.pricing_model, "custom-1");
        assert_eq!(reloaded.custom_pricing_models.len(), 1);
        assert_eq!(reloaded.custom_pricing_models[0].label, "MyModel 1.0");
        let _ = fs::remove_dir_all(&dir);
    }
}
