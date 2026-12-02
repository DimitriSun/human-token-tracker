import React from "react";
import type { AppUsageItem } from "../types/telemetry";
import { formatCompact } from "../lib/format";

interface TopAppsCardProps {
  apps: AppUsageItem[];
}

export const TopAppsCard: React.FC<TopAppsCardProps> = ({ apps }) => {
  const maxVal = Math.max(1, ...apps.map((a) => a.total_tokens));

  return (
    <div className="m3-card animate-m3-enter p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
            Top Context Consumers
          </h3>
          <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
            仅按进程名聚合 · 绝不保存窗口标题
          </p>
        </div>
        <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]">
          {apps.length} apps
        </span>
      </div>

      {apps.length === 0 ? (
        <div className="flex-1 min-h-[150px] flex items-center justify-center text-xs text-[var(--md-sys-color-on-surface-variant)] font-mono-num">
          等待采集 · 切换或滚动任意应用窗口即可统计
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {apps.slice(0, 6).map((item) => {
            const ratio = Math.max(4, (item.total_tokens / maxVal) * 100);
            return (
              <div key={item.app} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-num font-medium text-[var(--md-sys-color-on-surface)] truncate max-w-[170px]">
                    {item.app}
                  </span>
                  <div className="flex items-center gap-2 font-mono-num text-[11px]">
                    <span className="text-[var(--md-sys-color-on-surface-variant)]">
                      IN {formatCompact(item.input_tokens)} · OUT {formatCompact(item.output_tokens)}
                    </span>
                    <span className="font-semibold text-[var(--md-sys-color-primary)] min-w-[42px] text-right">
                      {formatCompact(item.total_tokens)}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--md-sys-color-surface-container-highest)]">
                  <div
                    className="h-full rounded-full origin-left"
                    style={{
                      width: `${ratio}%`,
                      background:
                        "linear-gradient(90deg, var(--md-sys-color-primary), var(--md-sys-color-secondary))",
                      transition: "width 380ms var(--m3-spring-spatial-default)",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
