import type { DashboardSnapshot, ThemeSeed } from "../types/telemetry";
import {
  estimateCostUsd,
  formatCompact,
  formatCost,
  formatUptime,
  getCarbonDiagnosis,
  getPricingModel,
} from "./format";

const DARK_ACCENTS: Record<ThemeSeed, { primary: string; secondary: string; tertiary: string }> = {
  cyan: { primary: "#6ae2f5", secondary: "#a8cde8", tertiary: "#d4baff" },
  blue: { primary: "#a8c7fa", secondary: "#7fd6c2", tertiary: "#f2b8b5" },
  amber: { primary: "#ffb876", secondary: "#9fd3c7", tertiary: "#d8bdf2" },
  emerald: { primary: "#6ee7b7", secondary: "#89cff0", tertiary: "#f5c384" },
};

const LIGHT_ACCENTS: Record<ThemeSeed, { primary: string; secondary: string; tertiary: string }> = {
  cyan: { primary: "#006876", secondary: "#2b6285", tertiary: "#674ea7" },
  blue: { primary: "#1a56db", secondary: "#0f766e", tertiary: "#a63d40" },
  amber: { primary: "#9c5200", secondary: "#1e6b5e", tertiary: "#6a4c93" },
  emerald: { primary: "#047857", secondary: "#156594", tertiary: "#9a5b13" },
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

export function renderCarbonReceipt(
  canvas: HTMLCanvasElement,
  snap: DashboardSnapshot
): void {
  const W = 840;
  const H = 1040;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const isLight = snap.settings.theme_mode === "light";
  const accent = (isLight ? LIGHT_ACCENTS : DARK_ACCENTS)[snap.settings.theme_seed] ??
    (isLight ? LIGHT_ACCENTS.cyan : DARK_ACCENTS.cyan);

  const bgOuter = isLight ? "#eef1f8" : "#101014";
  const bgCard = isLight ? "#ffffff" : "#191920";
  const borderCard = isLight ? "#cfd5e4" : "#343444";
  const bgTile = isLight ? "#f4f6fb" : "#21212b";
  const bgTrackCard = isLight ? "#f0f2f8" : "#14141b";
  const bgBarTrack = isLight ? "#dbe0ec" : "#2b2b38";
  const fgTitle = isLight ? "#181a21" : "#ece9f2";
  const fgMuted = isLight ? "#5a5f72" : "#9d99ab";
  const fgSub = isLight ? "#44495a" : "#b8b4c4";
  const fgSuccess = isLight ? "#0d7a45" : "#7ee2a8";
  const fgErr = isLight ? "#ba1a1a" : "#ffb4ab";
  const fgWarn = isLight ? "#a66900" : "#ffcf70";

  const pricing = getPricingModel(
    snap.settings.pricing_model,
    snap.settings.custom_pricing_models
  );
  const cost = estimateCostUsd(
    snap.today,
    snap.settings.pricing_model,
    snap.settings.custom_pricing_models
  );
  const dateStr = new Date().toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  // 1. Background canvas + subtle tonal radial glow
  ctx.fillStyle = bgOuter;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.82, 110, 20, W * 0.82, 110, 420);
  glow.addColorStop(0, `${accent.primary}${isLight ? "18" : "22"}`);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Outer M3 Card Frame
  roundRectPath(ctx, 36, 36, W - 72, H - 72, 34);
  ctx.fillStyle = bgCard;
  ctx.fill();
  ctx.strokeStyle = borderCard;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. Header Row
  ctx.fillStyle = accent.primary;
  ctx.font = "700 15px 'JetBrains Mono Variable', Consolas, monospace";
  ctx.fillText("CARBON COMPUTE INVOICE // ZERO-OCR TELEMETRY", 74, 92);

  ctx.fillStyle = fgTitle;
  ctx.font = "700 36px 'Inter Variable', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText("Human Token Tracker", 74, 140);

  // Status badge pill
  const statusText = snap.quota_5h.exceeded ? "429 RATE LIMITED" : snap.status;
  roundRectPath(ctx, W - 252, 102, 178, 38, 19);
  ctx.fillStyle = snap.quota_5h.exceeded
    ? isLight
      ? "#ffdad6"
      : "#93000a"
    : bgTile;
  ctx.fill();
  ctx.fillStyle = snap.quota_5h.exceeded
    ? isLight
      ? "#5c0005"
      : "#ffdad6"
    : accent.primary;
  ctx.font = "700 14px 'JetBrains Mono Variable', Consolas, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`● ${statusText}`, W - 163, 126);
  ctx.textAlign = "left";

  ctx.fillStyle = fgMuted;
  ctx.font = "500 15px 'JetBrains Mono Variable', Consolas, monospace";
  ctx.fillText(
    `MODEL: homo-sapiens-1.0   ·   DATE: ${dateStr}   ·   BOOT: ${formatUptime(snap.boot_uptime_secs)}`,
    74,
    174
  );

  // Divider
  ctx.strokeStyle = borderCard;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(74, 200);
  ctx.lineTo(W - 74, 200);
  ctx.stroke();

  // 3. Hero KPI 2x2 Grid
  const kpis = [
    {
      label: "INPUT TOKENS",
      value: formatCompact(snap.today.input_tokens),
      sub: "Zero-OCR 屏幕阅读",
      color: accent.primary,
    },
    {
      label: "CACHED INPUT",
      value: formatCompact(snap.today.cached_tokens),
      sub: `KV 缓存命中率 ${snap.cache_hit_rate.toFixed(1)}%`,
      color: accent.secondary,
    },
    {
      label: "OUTPUT TOKENS",
      value: formatCompact(snap.today.output_tokens),
      sub: `${snap.today.keystrokes.toLocaleString("en-US")} 次敲击`,
      color: accent.tertiary,
    },
    {
      label: `EST. COST (${pricing.label})`,
      value: formatCost(cost),
      sub: `Vision ${formatCompact(snap.today.vision_tokens)} · Think ${formatCompact(snap.today.thinking_tokens)}`,
      color: fgSuccess,
    },
  ];

  kpis.forEach((k, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 74 + col * 356;
    const y = 224 + row * 144;
    roundRectPath(ctx, x, y, 336, 126, 24);
    ctx.fillStyle = bgTile;
    ctx.fill();

    ctx.fillStyle = fgMuted;
    ctx.font = "600 13px 'JetBrains Mono Variable', Consolas, monospace";
    ctx.fillText(k.label, x + 24, y + 34);

    ctx.fillStyle = k.color;
    ctx.font = "700 42px 'JetBrains Mono Variable', Consolas, monospace";
    ctx.fillText(k.value, x + 24, y + 84);

    ctx.fillStyle = fgSub;
    ctx.font = "500 13px 'Inter Variable', 'Microsoft YaHei UI', sans-serif";
    ctx.fillText(k.sub, x + 24, y + 110);
  });

  // 4. Quota Bars: 5h Limit + Week Limit + Context
  const quotas = [
    {
      label: "5H LIMIT (Rolling 5h)",
      used: snap.quota_5h.used,
      limit: snap.quota_5h.limit,
      pct: snap.quota_5h.pct,
      color: snap.quota_5h.exceeded ? fgErr : accent.primary,
    },
    {
      label: "WEEK LIMIT (7-Day Quota)",
      used: snap.quota_week.used,
      limit: snap.quota_week.limit,
      pct: snap.quota_week.pct,
      color: snap.quota_week.exceeded ? fgErr : accent.secondary,
    },
    {
      label: "CONTEXT WINDOW (Today)",
      used: snap.context_used,
      limit: snap.context_limit,
      pct: snap.context_pct,
      color: snap.context_pct >= 85 ? fgWarn : accent.tertiary,
    },
  ];

  roundRectPath(ctx, 74, 524, W - 148, 214, 24);
  ctx.fillStyle = bgTrackCard;
  ctx.fill();

  quotas.forEach((q, idx) => {
    const y = 558 + idx * 62;
    ctx.fillStyle = fgTitle;
    ctx.font = "600 14px 'JetBrains Mono Variable', Consolas, monospace";
    ctx.fillText(q.label, 102, y);

    ctx.textAlign = "right";
    ctx.fillStyle = q.color;
    ctx.fillText(
      `${formatCompact(q.used)} / ${formatCompact(q.limit)} (${q.pct.toFixed(1)}%)`,
      W - 102,
      y
    );
    ctx.textAlign = "left";

    // Bar track
    roundRectPath(ctx, 102, y + 12, W - 204, 14, 7);
    ctx.fillStyle = bgBarTrack;
    ctx.fill();

    // Bar fill
    const fillW = Math.max(12, ((W - 204) * Math.min(100, q.pct)) / 100);
    roundRectPath(ctx, 102, y + 12, fillW, 14, 7);
    ctx.fillStyle = q.color;
    ctx.fill();
  });

  // 5. Top 3 Apps + Diagnosis
  ctx.fillStyle = fgMuted;
  ctx.font = "600 13px 'JetBrains Mono Variable', Consolas, monospace";
  ctx.fillText("TOP CONSUMERS (PROCESS ONLY)", 74, 774);

  const top3 = snap.top_apps.slice(0, 3);
  if (top3.length === 0) {
    ctx.fillStyle = fgMuted;
    ctx.font = "500 15px 'JetBrains Mono Variable', Consolas, monospace";
    ctx.fillText("No active desktop sessions recorded yet.", 74, 808);
  } else {
    top3.forEach((app, i) => {
      const y = 808 + i * 32;
      ctx.fillStyle = fgTitle;
      ctx.font = "600 15px 'JetBrains Mono Variable', Consolas, monospace";
      ctx.fillText(`0${i + 1}  ${app.app}`, 74, y);
      ctx.textAlign = "right";
      ctx.fillStyle = accent.primary;
      ctx.fillText(`${formatCompact(app.total_tokens)} tokens`, W - 74, y);
      ctx.textAlign = "left";
    });
  }

  // Diagnosis callout box
  roundRectPath(ctx, 74, 902, W - 148, 66, 18);
  ctx.fillStyle = bgTile;
  ctx.fill();
  ctx.fillStyle = accent.primary;
  ctx.font = "600 15px 'Inter Variable', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText(`“${getCarbonDiagnosis(snap)}”`, 96, 941, W - 192);

  // Footer
  ctx.fillStyle = fgMuted;
  ctx.font = "500 12px 'JetBrains Mono Variable', Consolas, monospace";
  ctx.fillText(
    "GENERATED LOCALLY BY HUMAN TOKEN TRACKER · ZERO OCR · ZERO DATA RETENTION",
    74,
    992
  );
}
