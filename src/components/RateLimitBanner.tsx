import React from "react";
import type { DashboardSnapshot } from "../types/telemetry";
import { formatCountdown } from "../lib/format";
import { MaterialIcon } from "./MaterialIcon";

interface RateLimitBannerProps {
  snapshot: DashboardSnapshot;
  onEditLimits: () => void;
}

export const RateLimitBanner: React.FC<RateLimitBannerProps> = ({
  snapshot,
  onEditLimits,
}) => {
  const { quota_5h, quota_week, context_pct } = snapshot;

  if (!quota_5h.exceeded && !quota_week.exceeded && context_pct < 90) {
    return null;
  }

  const isError = quota_5h.exceeded || quota_week.exceeded;
  const code = quota_5h.exceeded
    ? "HTTP 429 · BIOLOGICAL_5H_LIMIT_EXCEEDED"
    : quota_week.exceeded
      ? "HTTP 429 · WEEKLY_COGNITIVE_QUOTA_EXHAUSTED"
      : "WARN · CONTEXT_WINDOW_SATURATING";

  const desc = quota_5h.exceeded
    ? `5 小时滚动算力已耗尽（预计 ${formatCountdown(quota_5h.resets_in_secs)} 后回血）。建议立刻摸鱼、起身接水，或临时降级至 homo-sapiens-mini。`
    : quota_week.exceeded
      ? `本周碳基认知额度已超载（${formatCountdown(quota_week.resets_in_secs)} 后重置）。请合理安排休眠以防止幻觉率上升。`
      : `当前 Context Window 占用已达 ${context_pct.toFixed(0)}%，注意力可能出现衰减——建议喝杯咖啡或午休 15 分钟执行 Context Compaction。`;

  return (
    <div
      className="animate-m3-enter rounded-[20px] px-4 py-3 flex items-center justify-between gap-3 border"
      style={{
        backgroundColor: isError
          ? "color-mix(in srgb, var(--md-sys-color-error-container) 78%, var(--md-sys-color-surface))"
          : "color-mix(in srgb, var(--md-sys-color-warning-container) 75%, var(--md-sys-color-surface))",
        borderColor: isError
          ? "color-mix(in srgb, var(--md-sys-color-error) 45%, transparent)"
          : "color-mix(in srgb, var(--md-sys-color-warning) 45%, transparent)",
        color: isError
          ? "var(--md-sys-color-on-error-container)"
          : "var(--md-sys-color-on-warning-container)",
      }}
    >
      <div className="flex items-start gap-3 min-w-0">
        <MaterialIcon name="warning" size={20} className="mt-0.5" />
        <div className="min-w-0">
          <div className="font-mono-num text-xs font-bold tracking-wide">{code}</div>
          <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{desc}</p>
        </div>
      </div>

      <button
        onClick={onEditLimits}
        className="m3-btn text-xs px-3 py-1.5 shrink-0 bg-black/25 hover:bg-black/40 border border-white/15"
      >
        调整限额
      </button>
    </div>
  );
};
