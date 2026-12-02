import React, { useState } from "react";
import type { DashboardSnapshot } from "../types/telemetry";
import { formatCompact, formatCountdown } from "../lib/format";
import { MaterialIcon } from "./MaterialIcon";
import { RollingNumber } from "./RollingNumber";

interface ResetQuotaPageProps {
  snapshot: DashboardSnapshot;
  onResetQuotas: (reset5h: boolean, resetWeek: boolean) => Promise<unknown>;
  onAfterReset?: () => void;
}

export const ResetQuotaPage: React.FC<ResetQuotaPageProps> = ({
  snapshot,
  onResetQuotas,
  onAfterReset,
}) => {
  const [flashDone, setFlashDone] = useState(false);
  const { quota_5h, quota_week, settings } = snapshot;
  const powerSave = settings.power_save_motion;

  const handleResetAll = async () => {
    await onResetQuotas(true, true);
    setFlashDone(true);
    window.setTimeout(() => setFlashDone(false), 2200);
    onAfterReset?.();
  };

  return (
    <div className="h-full min-h-[540px] flex flex-col justify-between gap-6 py-2">
      {/* Top Status Preview: 5h Limit & Week Limit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="m3-card animate-m3-enter p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              5h Limit 当前已用
            </div>
            <div className="flex items-baseline gap-1.5 mt-1">
              <RollingNumber
                value={quota_5h.used}
                format={formatCompact}
                powerSave={powerSave}
                className="text-2xl font-bold text-[var(--md-sys-color-primary)]"
              />
              <span className="text-xs font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                / {formatCompact(quota_5h.limit)} ({quota_5h.pct.toFixed(1)}%)
              </span>
            </div>
          </div>
          <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]">
            {quota_5h.resets_in_secs > 0 ? formatCountdown(quota_5h.resets_in_secs) : "Clean"}
          </span>
        </div>

        <div className="m3-card animate-m3-enter p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              Week Limit 当前已用
            </div>
            <div className="flex items-baseline gap-1.5 mt-1">
              <RollingNumber
                value={quota_week.used}
                format={formatCompact}
                powerSave={powerSave}
                className="text-2xl font-bold text-[var(--md-sys-color-secondary)]"
              />
              <span className="text-xs font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                / {formatCompact(quota_week.limit)} ({quota_week.pct.toFixed(1)}%)
              </span>
            </div>
          </div>
          <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]">
            {quota_week.resets_in_secs > 0 ? formatCountdown(quota_week.resets_in_secs) : "Clean"}
          </span>
        </div>
      </div>

      {/* Center Single Hero Reset Button (Borderless + Soft Glow Shadow) */}
      <div className="flex-1 flex flex-col items-center justify-center gap-5">
        <button
          type="button"
          onClick={handleResetAll}
          className="m3-btn group relative w-52 h-52 rounded-full flex flex-col items-center justify-center gap-2.5 bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)] hover:scale-[1.03] active:scale-[0.95] transition-all duration-300"
          style={{ boxShadow: "var(--card-shadow-hover)" }}
        >
          <div className="w-16 h-16 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] flex items-center justify-center shadow-lg transition-transform duration-300 group-hover:-rotate-45">
            <MaterialIcon name={flashDone ? "check" : "refresh"} size={30} />
          </div>
          <span className="text-base font-bold tracking-tight">
            {flashDone ? "额度已满血重置" : "重置额度"}
          </span>
          <span className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
            5h Limit + Week Limit
          </span>
        </button>

        <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] font-mono-num text-center">
          仅清零当前 5 小时与周配额窗口计数 · 历史日/周/月汇总与热力图完整保留
        </p>
      </div>

      {/* Bottom Quote Only (borderless tonal container) */}
      <div
        className="rounded-[var(--card-radius)] py-5 px-6 bg-[var(--md-sys-color-surface-container-low)] text-center"
        style={{ boxShadow: "var(--card-shadow)" }}
      >
        <div
          className="text-lg md:text-xl font-bold tracking-tight"
          style={{ color: "var(--md-sys-color-primary)", fontFamily: "var(--font-display)" }}
        >
          The Power Of The Tibo, In The Palm Of My Hand
        </div>
      </div>
    </div>
  );
};
