use crate::models::{DebugBand, DebugInspectionResult};
use base64::Engine as _;
use std::collections::{HashMap, VecDeque};
use std::time::Instant;

#[cfg(windows)]
use windows_sys::Win32::Foundation::{CloseHandle, HWND, POINT, RECT};
#[cfg(windows)]
use windows_sys::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
};
#[cfg(windows)]
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
#[cfg(windows)]
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetClientRect, GetForegroundWindow, GetSystemMetrics, GetWindowRect, GetWindowThreadProcessId,
    IsIconic, IsWindowVisible, SM_CXSCREEN, SM_CYSCREEN,
};
#[cfg(windows)]
use windows_sys::Win32::Graphics::Gdi::ClientToScreen;

#[derive(Debug, Clone, Default)]
pub struct ScanOutcome {
    pub app: String,
    pub skipped: bool,
    #[allow(dead_code)]
    pub skip_reason: &'static str,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub vision_tokens: u64,
    pub system_lines: u32,
    pub text_lines: u32,
    pub elapsed_ms: f32,
}

#[derive(Debug, Clone)]
pub struct WindowSnapshot {
    pub hwnd: usize,
    pub app: String,
    pub width: u32,
    pub height: u32,
    pub dpi: u32,
    pub is_fullscreen: bool,
    pub bgra: Vec<u8>,
}

const THUMB_W: usize = 64;
const THUMB_H: usize = 36;
const MAX_SEEN_FPS: usize = 6000;
const EDGE_DIFF_THRESHOLD: i32 = 26;

/// Pure-math Zero-OCR Ink Entropy Engine.
/// Never runs OCR, never decodes characters, never persists screenshots.
pub struct InkEntropyEngine {
    last_thumb: Vec<u8>,
    last_hwnd: usize,
    /// Ring buffer + fast lookup for today's seen 64-bit line fingerprints
    seen_order: VecDeque<u64>,
    seen_buckets: HashMap<u16, Vec<u64>>,
    /// Per-app static chrome detector: (app, y_slot, quantized_fp) -> hit count
    static_chrome: HashMap<(String, u16, u64), u16>,
    /// Reusable BGRA capture buffer
    reusable_buf: Vec<u8>,
}

impl InkEntropyEngine {
    pub fn new() -> Self {
        Self {
            last_thumb: Vec::new(),
            last_hwnd: 0,
            seen_order: VecDeque::with_capacity(MAX_SEEN_FPS),
            seen_buckets: HashMap::new(),
            static_chrome: HashMap::new(),
            reusable_buf: Vec::new(),
        }
    }

    pub fn reset_daily_cache(&mut self) {
        self.seen_order.clear();
        self.seen_buckets.clear();
        self.static_chrome.clear();
        self.last_thumb.clear();
    }

    pub fn scan_foreground(
        &mut self,
        excluded_apps: &[String],
        scroll_up_bias: bool,
        own_pid: u32,
    ) -> ScanOutcome {
        let start = Instant::now();
        let Some(snap) = capture_foreground_client(own_pid, &mut self.reusable_buf) else {
            return ScanOutcome {
                skipped: true,
                skip_reason: "no_target_window",
                elapsed_ms: start.elapsed().as_secs_f32() * 1000.0,
                ..Default::default()
            };
        };

        let app_lower = snap.app.to_lowercase();
        if snap.is_fullscreen || excluded_apps.iter().any(|e| e.to_lowercase() == app_lower) {
            return ScanOutcome {
                app: snap.app,
                skipped: true,
                skip_reason: if snap.is_fullscreen {
                    "fullscreen_paused"
                } else {
                    "excluded_app"
                },
                elapsed_ms: start.elapsed().as_secs_f32() * 1000.0,
                ..Default::default()
            };
        }

        // Fast thumbnail delta gate
        let thumb = compute_thumbnail(&snap.bgra, snap.width as usize, snap.height as usize);
        if snap.hwnd == self.last_hwnd && self.last_thumb.len() == thumb.len() {
            let changed_ratio = thumbnail_diff_ratio(&self.last_thumb, &thumb);
            if changed_ratio < 0.028 {
                return ScanOutcome {
                    app: snap.app,
                    skipped: true,
                    skip_reason: "frame_unchanged",
                    elapsed_ms: start.elapsed().as_secs_f32() * 1000.0,
                    ..Default::default()
                };
            }
        }
        self.last_hwnd = snap.hwnd;
        self.last_thumb = thumb;

        let (mut outcome, _, _) =
            self.analyze_snapshot(&snap, scroll_up_bias, false, true);
        outcome.elapsed_ms = start.elapsed().as_secs_f32() * 1000.0;
        outcome
    }

    /// On-demand Debug Inspector: captures foreground window (or provided window) and returns
    /// bounding boxes + non-readable ink-entropy edge map (zero text disclosure).
    pub fn inspect_foreground_debug(&mut self, own_pid: u32) -> Result<DebugInspectionResult, String> {
        let start = Instant::now();
        let snap = capture_foreground_client(own_pid, &mut self.reusable_buf)
            .ok_or_else(|| "请先切换到一个目标窗口（如浏览器或编辑器），再点击 3 秒延迟抓取".to_string())?;

        let (outcome, bands, edge_map) = self.analyze_snapshot(&snap, false, true, false);
        let (em_w, em_h, em_bytes) = edge_map.unwrap_or((1, 1, vec![0]));
        let edge_map_base64 = base64::engine::general_purpose::STANDARD.encode(&em_bytes);

        Ok(DebugInspectionResult {
            app: snap.app,
            width: snap.width,
            height: snap.height,
            dpi: snap.dpi,
            elapsed_ms: start.elapsed().as_secs_f32() * 1000.0,
            input_tokens: outcome.input_tokens,
            cached_tokens: outcome.cached_tokens,
            vision_tokens: outcome.vision_tokens,
            system_lines: outcome.system_lines,
            bands,
            edge_map_base64,
            edge_map_w: em_w,
            edge_map_h: em_h,
        })
    }

    fn analyze_snapshot(
        &mut self,
        snap: &WindowSnapshot,
        scroll_up_bias: bool,
        collect_debug: bool,
        mutate_cache: bool,
    ) -> (ScanOutcome, Vec<DebugBand>, Option<(u32, u32, Vec<u8>)>) {
        let w = snap.width as usize;
        let h = snap.height as usize;
        let step = if w > 2200 || h > 1400 { 2usize } else { 1usize };
        let sw = w / step;
        let sh = h / step;
        if sw < 64 || sh < 64 {
            return (
                ScanOutcome {
                    app: snap.app.clone(),
                    skipped: true,
                    skip_reason: "window_too_small",
                    ..Default::default()
                },
                Vec::new(),
                None,
            );
        }

        let dpi_scale = (snap.dpi as f32 / 96.0).clamp(1.0, 3.0) / (step as f32);

        // Pass 1: Horizontal 1D gradient per sampled row + optional downscaled edge map
        let mut row_edges = vec![0u32; sh];
        let mut row_bins = vec![[0u16; 64]; sh];

        let em_w: u32 = 240;
        let em_h: u32 = ((em_w as f32 * sh as f32 / sw as f32).round() as u32).clamp(60, 180);
        let mut edge_map = if collect_debug {
            Some(vec![0u8; (em_w * em_h) as usize])
        } else {
            None
        };

        for sy in 0..sh {
            let y = sy * step;
            let row_offset = y * w * 4;
            let mut prev_luma = luma_at(&snap.bgra, row_offset);
            let mut edges_in_row = 0u32;
            let bins = &mut row_bins[sy];
            let em_y = if collect_debug {
                ((sy * em_h as usize) / sh).min(em_h as usize - 1)
            } else {
                0
            };

            for sx in 1..sw {
                let x = sx * step;
                let idx = row_offset + x * 4;
                let cur_luma = luma_at(&snap.bgra, idx);
                let diff = (cur_luma - prev_luma).abs();
                if diff >= EDGE_DIFF_THRESHOLD {
                    edges_in_row += 1;
                    let bin = (sx * 64) / sw;
                    bins[bin] = bins[bin].saturating_add(1);
                    if let Some(ref mut em) = edge_map {
                        let em_x = ((sx * em_w as usize) / sw).min(em_w as usize - 1);
                        let em_idx = em_y * em_w as usize + em_x;
                        em[em_idx] = em[em_idx].saturating_add(48);
                    }
                }
                prev_luma = cur_luma;
            }
            row_edges[sy] = edges_in_row;
        }

        // Pass 2: Segment contiguous active vertical bands (tolerating 1px vertical gap)
        let row_min_edges = (sw as u32 / 140).max(5);
        let mut raw_bands: Vec<(usize, usize)> = Vec::new();
        let mut in_band = false;
        let mut b_start = 0usize;
        let mut gap = 0usize;

        for sy in 0..sh {
            if row_edges[sy] >= row_min_edges {
                if !in_band {
                    in_band = true;
                    b_start = sy;
                }
                gap = 0;
            } else if in_band {
                gap += 1;
                if gap > 1 {
                    raw_bands.push((b_start, sy - gap));
                    in_band = false;
                }
            }
        }
        if in_band {
            raw_bands.push((b_start, sh - 1));
        }

        // Pass 3 + 4 + 5: Filter bands, estimate tokens, check fingerprints
        let min_text_h = (7.0 * dpi_scale).max(6.0) as usize;
        let max_text_h = (46.0 * dpi_scale).max(28.0) as usize;
        let vision_min_h = (56.0 * dpi_scale).max(40.0) as usize;

        let mut input_tokens = 0u64;
        let mut cached_tokens = 0u64;
        let mut vision_area_px = 0u64;
        let mut system_lines = 0u32;
        let mut text_lines = 0u32;
        let mut debug_bands = Vec::new();
        let mut pending_new_fps: Vec<u64> = Vec::new();

        for (y0, y1) in raw_bands {
            let bh = y1 - y0 + 1;

            // Merge 64-bin profile for this band
            let mut band_bins = [0u32; 64];
            let mut total_edges = 0u32;
            for sy in y0..=y1 {
                total_edges += row_edges[sy];
                for b in 0..64 {
                    band_bins[b] += row_bins[sy][b] as u32;
                }
            }

            // Active horizontal span
            let active_bin_thresh = (bh as u32 / 3).max(2);
            let mut first_bin = 64usize;
            let mut last_bin = 0usize;
            let mut active_bins = 0usize;
            for b in 0..64 {
                if band_bins[b] >= active_bin_thresh {
                    if first_bin == 64 {
                        first_bin = b;
                    }
                    last_bin = b;
                    active_bins += 1;
                }
            }
            if active_bins == 0 {
                continue;
            }

            let bx0 = (first_bin * w) / 64;
            let bx1 = (((last_bin + 1) * w) / 64).min(w);
            let active_width_px = (active_bins as f32 / 64.0) * (sw as f32);

            // Large non-text visual block -> check if rich image/video for Vision Tokens
            if bh >= vision_min_h {
                let bg_purity = sample_bg_purity(
                    &snap.bgra,
                    w,
                    bx0,
                    bx1,
                    y0 * step,
                    (y1 * step).min(h - 1),
                );
                if bg_purity < 0.52 && active_bins >= 10 {
                    let area = ((bx1 - bx0) as u64) * ((bh * step) as u64);
                    vision_area_px = vision_area_px.saturating_add(area);
                    if collect_debug {
                        debug_bands.push(DebugBand {
                            x: bx0 as u32,
                            y: (y0 * step) as u32,
                            w: (bx1 - bx0) as u32,
                            h: (bh * step) as u32,
                            kind: "vision".into(),
                            est_tokens: ((area as f64 / (320.0 * 320.0)) * 128.0).clamp(48.0, 258.0)
                                as u64,
                        });
                    }
                }
                continue;
            }

            // Filter A: Characteristic rendered text line height
            if bh < min_text_h || bh > max_text_h {
                continue;
            }
            // Reject tiny noise specks or single vertical divider lines
            if active_bins < 2 || total_edges < (bh as u32 * 2).max(12) {
                continue;
            }

            // Filter B: Dominant background color purity (kills noisy photos/textures)
            let bg_purity = sample_bg_purity(
                &snap.bgra,
                w,
                bx0,
                bx1,
                y0 * step,
                (y1 * step).min(h - 1),
            );
            if bg_purity < 0.44 {
                continue;
            }

            // Filter C: Stroke density sanity (strokes per horizontal pixel of active text)
            let stroke_density = total_edges as f32 / (active_width_px * bh as f32).max(1.0);
            if stroke_density < 0.035 || stroke_density > 0.65 {
                continue;
            }

            // Pass 4: Geometric Token Estimation
            // Effective glyph height clamped to common UI font sizes
            let char_h = (bh as f32).clamp(11.0 * dpi_scale, 30.0 * dpi_scale);
            let glyph_slots = active_width_px / char_h;
            // Blend between Latin/code (~0.46 tok/slot) and dense CJK (~1.25 tok/slot) using stroke density
            let cjk_factor = ((stroke_density - 0.11) / 0.14).clamp(0.0, 1.0);
            let tokens_per_slot = 0.48 + cjk_factor * 0.78;
            let est_tokens = (glyph_slots * tokens_per_slot).round().clamp(1.0, 160.0) as u64;

            // Pass 5: 64-bit Perceptual Line Fingerprint (zero readable text!)
            let fp = compute_line_fingerprint(&band_bins);
            let y_slot = ((y0 * step) / 24) as u16;

            // Detect static window chrome (menus/toolbars pinned at same Y slot)
            let chrome_key = (snap.app.clone(), y_slot, fp & 0xFFFF_FFFF_0000_0000);
            let is_system_chrome = if mutate_cache {
                let hits = self.static_chrome.entry(chrome_key).or_insert(0);
                *hits = hits.saturating_add(1);
                *hits >= 5
            } else {
                self.static_chrome.get(&chrome_key).copied().unwrap_or(0) >= 5
            };

            if is_system_chrome {
                system_lines += 1;
                if collect_debug {
                    debug_bands.push(DebugBand {
                        x: bx0 as u32,
                        y: (y0 * step) as u32,
                        w: (bx1 - bx0) as u32,
                        h: (bh * step) as u32,
                        kind: "system".into(),
                        est_tokens: 0,
                    });
                }
                continue;
            }

            let was_seen = self.is_fingerprint_seen(fp);
            let is_cached = was_seen || (scroll_up_bias && (y0 % 3 != 0));

            text_lines += 1;
            if is_cached {
                cached_tokens = cached_tokens.saturating_add(est_tokens);
                if collect_debug {
                    debug_bands.push(DebugBand {
                        x: bx0 as u32,
                        y: (y0 * step) as u32,
                        w: (bx1 - bx0) as u32,
                        h: (bh * step) as u32,
                        kind: "cache".into(),
                        est_tokens,
                    });
                }
            } else {
                if mutate_cache {
                    pending_new_fps.push(fp);
                }
                input_tokens = input_tokens.saturating_add(est_tokens);
                if collect_debug {
                    debug_bands.push(DebugBand {
                        x: bx0 as u32,
                        y: (y0 * step) as u32,
                        w: (bx1 - bx0) as u32,
                        h: (bh * step) as u32,
                        kind: "input".into(),
                        est_tokens,
                    });
                }
            }
        }

        // Commit newly seen line fingerprints after the full frame finishes so lines on the
        // same fresh page never falsely self-collide as cache hits.
        for fp in pending_new_fps {
            self.insert_fingerprint(fp);
        }

        // Convert significant visual image blocks into multimodal vision tokens (capped per scan)
        let viewport_area = (w as u64) * (h as u64);
        let vision_tokens = if vision_area_px > viewport_area / 12 {
            let ratio = vision_area_px as f64 / viewport_area.max(1) as f64;
            (ratio * 512.0).round().clamp(64.0, 516.0) as u64
        } else {
            0
        };

        let outcome = ScanOutcome {
            app: snap.app.clone(),
            skipped: false,
            skip_reason: "",
            input_tokens,
            cached_tokens,
            vision_tokens,
            system_lines,
            text_lines,
            elapsed_ms: 0.0,
        };

        let em_out = edge_map.map(|bytes| (em_w, em_h, bytes));
        (outcome, debug_bands, em_out)
    }

    fn is_fingerprint_seen(&self, fp: u64) -> bool {
        let bucket_key = (fp >> 48) as u16;
        if let Some(list) = self.seen_buckets.get(&bucket_key) {
            for &existing in list {
                if (existing ^ fp).count_ones() <= 6 {
                    return true;
                }
            }
        }
        false
    }

    fn insert_fingerprint(&mut self, fp: u64) {
        if self.seen_order.len() >= MAX_SEEN_FPS {
            if let Some(old) = self.seen_order.pop_front() {
                let key = (old >> 48) as u16;
                if let Some(list) = self.seen_buckets.get_mut(&key) {
                    if let Some(pos) = list.iter().position(|&x| x == old) {
                        list.swap_remove(pos);
                    }
                    if list.is_empty() {
                        self.seen_buckets.remove(&key);
                    }
                }
            }
        }
        self.seen_order.push_back(fp);
        let key = (fp >> 48) as u16;
        let entry = self.seen_buckets.entry(key).or_default();
        if entry.len() < 48 {
            entry.push(fp);
        }
    }
}

#[inline(always)]
fn luma_at(bgra: &[u8], idx: usize) -> i32 {
    let b = bgra[idx] as i32;
    let g = bgra[idx + 1] as i32;
    let r = bgra[idx + 2] as i32;
    (77 * r + 150 * g + 29 * b) >> 8
}

fn compute_thumbnail(bgra: &[u8], w: usize, h: usize) -> Vec<u8> {
    let mut thumb = vec![0u8; THUMB_W * THUMB_H];
    for ty in 0..THUMB_H {
        let y = (ty * h) / THUMB_H;
        for tx in 0..THUMB_W {
            let x = (tx * w) / THUMB_W;
            let idx = (y * w + x) * 4;
            thumb[ty * THUMB_W + tx] = luma_at(bgra, idx) as u8;
        }
    }
    thumb
}

fn thumbnail_diff_ratio(a: &[u8], b: &[u8]) -> f32 {
    let mut changed = 0usize;
    for (&pa, &pb) in a.iter().zip(b.iter()) {
        if (pa as i32 - pb as i32).abs() > 10 {
            changed += 1;
        }
    }
    changed as f32 / a.len().max(1) as f32
}

/// Samples a quantized 64-bin RGB color histogram inside a band and returns the share of the
/// top 2 color bins. Clean rendered text sits on a uniform background (>= 0.45); busy photos don't.
fn sample_bg_purity(
    bgra: &[u8],
    stride_w: usize,
    x0: usize,
    x1: usize,
    y0: usize,
    y1: usize,
) -> f32 {
    if x1 <= x0 || y1 <= y0 {
        return 0.0;
    }
    let mut hist = [0u32; 64];
    let mut total = 0u32;
    let x_step = ((x1 - x0) / 36).max(1);
    let y_step = ((y1 - y0) / 6).max(1);

    let mut y = y0;
    while y <= y1 {
        let row = y * stride_w * 4;
        let mut x = x0;
        while x < x1 {
            let idx = row + x * 4;
            if idx + 2 < bgra.len() {
                let b = (bgra[idx] >> 6) as usize;
                let g = (bgra[idx + 1] >> 6) as usize;
                let r = (bgra[idx + 2] >> 6) as usize;
                hist[(r << 4) | (g << 2) | b] += 1;
                total += 1;
            }
            x += x_step;
        }
        y += y_step;
    }

    if total == 0 {
        return 0.0;
    }
    let mut top1 = 0u32;
    let mut top2 = 0u32;
    for &c in &hist {
        if c >= top1 {
            top2 = top1;
            top1 = c;
        } else if c > top2 {
            top2 = c;
        }
    }
    (top1 + top2) as f32 / total as f32
}

/// 1D difference-hash (dHash) over the 64 horizontal stroke-density bins.
/// Captures exact word-gap rhythm and stroke peaks along a line rather than just line width,
/// so two different full-width lines hash differently while the same line scrolled vertically matches.
fn compute_line_fingerprint(bins: &[u32; 64]) -> u64 {
    let mut fp = 0u64;
    for i in 0..64 {
        let next = bins[(i + 1) & 63];
        if bins[i] > next || (bins[i] == next && bins[i] > 0 && (i & 1) == 0) {
            fp |= 1u64 << i;
        }
    }
    fp
}

#[cfg(windows)]
pub fn get_process_name_for_hwnd(hwnd: HWND) -> Option<(u32, String)> {
    unsafe {
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return None;
        }
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return Some((pid, format!("pid-{}.exe", pid)));
        }
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len);
        CloseHandle(handle);
        if ok != 0 && len > 0 {
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            let name = full
                .rsplit('\\')
                .next()
                .unwrap_or("unknown.exe")
                .to_string();
            Some((pid, name))
        } else {
            Some((pid, format!("pid-{}.exe", pid)))
        }
    }
}

#[cfg(windows)]
pub fn capture_foreground_client(own_pid: u32, buf: &mut Vec<u8>) -> Option<WindowSnapshot> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return None;
        }

        let (pid, app) = get_process_name_for_hwnd(hwnd)?;
        if pid == own_pid {
            return None;
        }

        let mut win_rect: RECT = std::mem::zeroed();
        if GetWindowRect(hwnd, &mut win_rect) == 0 {
            return None;
        }
        let screen_w = GetSystemMetrics(SM_CXSCREEN);
        let screen_h = GetSystemMetrics(SM_CYSCREEN);
        let is_fullscreen = win_rect.left <= 0
            && win_rect.top <= 0
            && (win_rect.right - win_rect.left) >= screen_w
            && (win_rect.bottom - win_rect.top) >= screen_h
            && !app.eq_ignore_ascii_case("chrome.exe")
            && !app.eq_ignore_ascii_case("msedge.exe")
            && !app.eq_ignore_ascii_case("firefox.exe")
            && !app.eq_ignore_ascii_case("code.exe")
            && !app.eq_ignore_ascii_case("windowsterminal.exe");

        let mut client_rect: RECT = std::mem::zeroed();
        if GetClientRect(hwnd, &mut client_rect) == 0 {
            return None;
        }
        let mut origin = POINT { x: 0, y: 0 };
        if ClientToScreen(hwnd, &mut origin) == 0 {
            return None;
        }

        let mut cw = client_rect.right - client_rect.left;
        let mut ch = client_rect.bottom - client_rect.top;
        if cw < 220 || ch < 140 {
            return None;
        }

        // Clamp capture area to primary visible bounds to avoid invalid GDI edges
        let cap_x = origin.x.max(0);
        let cap_y = origin.y.max(0);
        cw = cw.min(screen_w - cap_x).min(2560);
        ch = ch.min(screen_h - cap_y).min(1440);
        if cw < 200 || ch < 120 {
            return None;
        }

        let dpi = {
            let d = GetDpiForWindow(hwnd);
            if d == 0 { 96 } else { d }
        };

        let screen_dc = GetDC(std::ptr::null_mut());
        if screen_dc.is_null() {
            return None;
        }
        let mem_dc = CreateCompatibleDC(screen_dc);
        if mem_dc.is_null() {
            ReleaseDC(std::ptr::null_mut(), screen_dc);
            return None;
        }
        let bitmap = CreateCompatibleBitmap(screen_dc, cw, ch);
        if bitmap.is_null() {
            DeleteDC(mem_dc);
            ReleaseDC(std::ptr::null_mut(), screen_dc);
            return None;
        }

        let old_obj = SelectObject(mem_dc, bitmap as _);
        let blt_ok = BitBlt(mem_dc, 0, 0, cw, ch, screen_dc, cap_x, cap_y, SRCCOPY);

        let byte_len = (cw as usize) * (ch as usize) * 4;
        buf.resize(byte_len, 0);

        let mut bmi: BITMAPINFO = std::mem::zeroed();
        bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        bmi.bmiHeader.biWidth = cw;
        bmi.bmiHeader.biHeight = -ch; // top-down DIB
        bmi.bmiHeader.biPlanes = 1;
        bmi.bmiHeader.biBitCount = 32;
        bmi.bmiHeader.biCompression = BI_RGB;

        let dib_ok = if blt_ok != 0 {
            GetDIBits(
                mem_dc,
                bitmap,
                0,
                ch as u32,
                buf.as_mut_ptr() as *mut _,
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(mem_dc, old_obj);
        DeleteObject(bitmap as _);
        DeleteDC(mem_dc);
        ReleaseDC(std::ptr::null_mut(), screen_dc);

        if dib_ok == 0 {
            return None;
        }

        Some(WindowSnapshot {
            hwnd: hwnd as usize,
            app,
            width: cw as u32,
            height: ch as u32,
            dpi,
            is_fullscreen,
            bgra: buf.clone(),
        })
    }
}

#[cfg(not(windows))]
pub fn capture_foreground_client(_own_pid: u32, _buf: &mut Vec<u8>) -> Option<WindowSnapshot> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_solid_bgra(w: usize, h: usize, r: u8, g: u8, b: u8) -> Vec<u8> {
        let mut buf = vec![0u8; w * h * 4];
        for px in buf.chunks_exact_mut(4) {
            px[0] = b;
            px[1] = g;
            px[2] = r;
            px[3] = 255;
        }
        buf
    }

    fn draw_synthetic_text_line(buf: &mut [u8], w: usize, y0: usize, line_h: usize, x0: usize, x1: usize, seed: usize) {
        for y in y0..(y0 + line_h) {
            for x in x0..x1 {
                // Simulate high-frequency glyph strokes separated by letter/word spaces
                let in_word = ((x + seed * 17) % 52) < 42;
                let stroke = ((x + y * 2 + seed * 7) % 6) < 2;
                if in_word && stroke {
                    let idx = (y * w + x) * 4;
                    buf[idx] = 235;
                    buf[idx + 1] = 235;
                    buf[idx + 2] = 240;
                }
            }
        }
    }

    #[test]
    fn blank_canvas_yields_zero_tokens() {
        let mut engine = InkEntropyEngine::new();
        let snap = WindowSnapshot {
            hwnd: 1,
            app: "chrome.exe".into(),
            width: 800,
            height: 600,
            dpi: 96,
            is_fullscreen: false,
            bgra: make_solid_bgra(800, 600, 18, 18, 22),
        };
        let (out, _, _) = engine.analyze_snapshot(&snap, false, false, true);
        assert_eq!(out.input_tokens, 0);
        assert_eq!(out.cached_tokens, 0);
        assert_eq!(out.vision_tokens, 0);
    }

    #[test]
    fn dark_mode_text_detects_input_then_cache_hit() {
        let mut engine = InkEntropyEngine::new();
        let mut bgra = make_solid_bgra(900, 600, 20, 20, 26);
        for i in 0..10 {
            draw_synthetic_text_line(&mut bgra, 900, 40 + i * 32, 16, 60, 740, i + 1);
        }
        let snap = WindowSnapshot {
            hwnd: 2,
            app: "Code.exe".into(),
            width: 900,
            height: 600,
            dpi: 96,
            is_fullscreen: false,
            bgra,
        };

        // First read -> fresh Input Tokens
        let (first, _, _) = engine.analyze_snapshot(&snap, false, false, true);
        assert!(first.text_lines >= 8, "expected >=8 lines, got {}", first.text_lines);
        assert!(first.input_tokens >= 100, "expected >=100 input tokens, got {}", first.input_tokens);
        assert_eq!(first.cached_tokens, 0);

        // Second read of identical text lines -> Cache Hit!
        let (second, _, _) = engine.analyze_snapshot(&snap, false, false, true);
        assert!(second.cached_tokens >= first.input_tokens / 2, "expected cache hit on re-read, got {}", second.cached_tokens);
    }
}
