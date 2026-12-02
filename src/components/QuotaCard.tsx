import React from "react";
import type { DailyPoint } from "../types/telemetry";
import { formatCompact, formatCountdown } from "../lib/format";
import { MaterialIcon, type IconName } from "./MaterialIcon";
import { RollingNumber } from "./RollingNumber";

interface QuotaCardProps {
  title: string;
  subtitle: string;
  icon: IconName;
  used: number;
  limit: number;
  pct: number;
  exceeded: boolean;
  resetLabel?: string;
  resetsInSecs?: number;
  sparkline?: DailyPoint[];
  accentRole?: "primary" | "secondary" | "tertiary";
  powerSave?: boolean;
  onEdit: () => void;
  delayMs?: number;
}

export const QuotaCard: React.FC<QuotaCardProps> = ({
  title,
  subtitle,
  icon,
  used,
  limit,
  pct,
  exceeded,
  resetLabel,
  resetsInSecs,
  sparkline,
  accentRole = "primary",
  powerSave = false,
  onEdit,
  delayMs = 0,
}) => {
  const clampedPct = Math.min(100, Math.max(0, pct));
  const isWarn = !exceeded && pct >= 80;

  const barColor = exceeded
    ? "var(--md-sys-color-error)"
    : isWarn
      ? "var(--md-sys-color-warning)"
      : accentRole === "secondary"
        ? "var(--md-sys-color-secondary)"
        : accentRole === "tertiary"
          ? "var(--md-sys-color-tertiary)"
          : "var(--md-sys-color-primary)";

  const badgeBg = exceeded
    ? "var(--md-sys-color-error-container)"
    : isWarn
      ? "var(--md-sys-color-warning-container)"
      : "var(--md-sys-color-surface-container-highest)";

  const badgeText = exceeded
    ? "var(--md-sys-color-on-error-container)"
    : isWarn
      ? "var(--md-sys-color-on-warning-container)"
      : "var(--md-sys-color-on-surface-variant)";

  const maxSpark = sparkline
    ? Math.max(1, ...sparkline.map((d) => d.total_tokens))
    : 1;

  return (
    <div
      className="m3-card m3-card-interactive animate-m3-enter p-4 flex flex-col justify-between gap-3"
      style={{ animationDelay: `${delayMs}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: exceeded
                ? "var(--md-sys-color-error-container)"
                : "var(--md-sys-color-surface-container-highest)",
              color: barColor,
            }}
          >
            <MaterialIcon name={exceeded ? "warning" : icon} size={19} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold tracking-tight text-[var(--md-sys-color-on-surface)] truncate">
                {title}
              </span>
              {exceeded && (
                <span
                  className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: badgeBg, color: badgeText }}
                >
                  429
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate">
              {subtitle}
            </p>
          </div>
        </div>

        <button
          onClick={onEdit}
          title={`修改 ${title} 限额`}
          className="m3-btn w-8 h-8 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]"
        >
          <MaterialIcon name="edit" size={15} />
        </button>
      </div>

      {/* Main Numbers */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <RollingNumber
            value={used}
            format={formatCompact}
            powerSave={powerSave}
            className="text-2xl font-bold tracking-tight text-[var(--md-sys-color-on-surface)]"
          />
          <span className="text-xs font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
            / {formatCompact(limit)}
          </span>
        </div>
        <span
          className="text-xs font-mono-num font-semibold px-2 py-0.5 rounded-full"
          style={{ backgroundColor: badgeBg, color: badgeText }}
        >
          {pct.toFixed(1)}%
        </span>
      </div>

      {/* M3 Expressive Track + Fill (GPU scaleX transform) */}
      <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-[var(--md-sys-color-surface-container-highest)]">
        <div
          className={`h-full w-full origin-left rounded-full relative overflow-hidden ${!powerSave && clampedPct > 2 ? "m3-progress-sheen" : ""}`}
          style={{
            backgroundColor: barColor,
            transform: `scaleX(${clampedPct / 100})`,
            transition: "transform var(--m3-dur-slow) var(--m3-spring-spatial-default), background-color 240ms ease",
          }}
        />
      </div>

      {/* Footer: Countdown + Optional 7-Day Sparkline */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
          {resetsInSecs !== undefined && resetsInSecs > 0
            ? `${resetLabel ?? "Refill"} · ${formatCountdown(resetsInSecs)}`
            : resetLabel ?? "Window healthy"}
        </span>

        {sparkline && sparkline.length > 0 && (
          <div className="flex items-end gap-1 h-4" title="过去 7 天每日消耗">
            {sparkline.map((pt, i) => {
              const hPct = Math.max(18, Math.round((pt.total_tokens / maxSpark) * 100));
              const isToday = i === sparkline.length - 1;
              return (
                <div
                  key={`${pt.day_label}-${i}`}
                  className="w-1.5 rounded-full transition-all duration-300"
                  style={{
                    height: `${hPct}%`,
                    backgroundColor: isToday
                      ? barColor
                      : "color-mix(in srgb, var(--md-sys-color-on-surface-variant) 35%, transparent)",
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
