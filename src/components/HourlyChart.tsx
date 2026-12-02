import React, { useEffect, useRef, useState } from "react";
import type { HourlyPoint } from "../types/telemetry";
import { formatCompact } from "../lib/format";

interface HourlyChartProps {
  hourly: HourlyPoint[];
}

export const HourlyChart: React.FC<HourlyChartProps> = ({ hourly }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const enterTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (enterTimerRef.current !== null) window.clearTimeout(enterTimerRef.current);
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  const handleBarEnter = (idx: number) => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
    }
    // 60ms smooth buffer prevents rapid strobing when sweeping cursor quickly across bars
    enterTimerRef.current = window.setTimeout(() => {
      setHoveredIdx(idx);
      enterTimerRef.current = null;
    }, 60);
  };

  const handleChartLeave = () => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    // 180ms linger buffer so brief gaps between bars never flash back to default text
    leaveTimerRef.current = window.setTimeout(() => {
      setHoveredIdx(null);
      leaveTimerRef.current = null;
    }, 180);
  };

  const totals = hourly.map(
    (h) => h.input_tokens + h.cached_tokens + h.output_tokens + h.vision_tokens
  );
  const maxVal = Math.max(100, ...totals);
  const hovered = hoveredIdx !== null ? hourly[hoveredIdx] : null;

  return (
    <div className="m3-card animate-m3-enter p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
            24h Token Throughput
          </h3>
          <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
            今日按小时分布 · Input / Cached / Output / Vision
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-sys-color-primary)]" />
            Input
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-sys-color-secondary)]" />
            Cache
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--md-sys-color-tertiary)]" />
            Out/Vis
          </span>
        </div>
      </div>

      {/* Buffered Hover Readout Bar */}
      <div className="h-6 flex items-center justify-between text-[11px] font-mono-num px-3 rounded-full bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]/40 transition-colors duration-200">
        {hovered ? (
          <>
            <span className="text-[var(--md-sys-color-on-surface)] font-semibold">
              {hovered.hour_label}
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[var(--md-sys-color-primary)]">
                IN {formatCompact(hovered.input_tokens)}
              </span>
              <span className="text-[var(--md-sys-color-secondary)]">
                CACHE {formatCompact(hovered.cached_tokens)}
              </span>
              <span className="text-[var(--md-sys-color-tertiary)]">
                OUT {formatCompact(hovered.output_tokens)}
              </span>
              {hovered.vision_tokens > 0 && (
                <span className="text-[var(--md-sys-color-warning)]">
                  VIS {formatCompact(hovered.vision_tokens)}
                </span>
              )}
            </div>
          </>
        ) : (
          <span className="text-[var(--md-sys-color-on-surface-variant)]">
            悬停柱状条查看各时段明细 · Peak {formatCompact(maxVal)} tok/h
          </span>
        )}
      </div>

      {/* Stacked Bars with Single Container Leave Handler */}
      <div
        onMouseLeave={handleChartLeave}
        className="h-36 flex items-end gap-0.5 pt-2 px-0.5"
      >
        {hourly.map((h, i) => {
          const total = totals[i];
          const heightPct = total > 0 ? Math.max(6, (total / maxVal) * 100) : 2;
          const inShare = total > 0 ? (h.input_tokens / total) * 100 : 0;
          const cacheShare = total > 0 ? (h.cached_tokens / total) * 100 : 0;
          const outVisShare = total > 0 ? ((h.output_tokens + h.vision_tokens) / total) * 100 : 0;
          const isHovered = hoveredIdx === i;

          return (
            <div
              key={h.hour_label}
              onMouseEnter={() => handleBarEnter(i)}
              className="flex-1 h-full flex flex-col justify-end items-center gap-1 cursor-pointer px-[2px]"
            >
              <div
                className="w-full max-w-[16px] rounded-t-md rounded-b-sm overflow-hidden flex flex-col justify-end"
                style={{
                  height: `${heightPct}%`,
                  transform: isHovered ? "scaleY(1.06)" : "scaleY(1)",
                  transformOrigin: "bottom",
                  backgroundColor:
                    total === 0
                      ? "var(--md-sys-color-surface-container-highest)"
                      : "transparent",
                  opacity: hoveredIdx !== null && !isHovered ? 0.68 : 1,
                  transition: "transform 200ms var(--m3-spring-spatial-fast), opacity 180ms ease",
                }}
              >
                {outVisShare > 0 && (
                  <div
                    style={{
                      height: `${outVisShare}%`,
                      backgroundColor: "var(--md-sys-color-tertiary)",
                    }}
                  />
                )}
                {cacheShare > 0 && (
                  <div
                    style={{
                      height: `${cacheShare}%`,
                      backgroundColor: "var(--md-sys-color-secondary)",
                    }}
                  />
                )}
                {inShare > 0 && (
                  <div
                    style={{
                      height: `${inShare}%`,
                      backgroundColor: "var(--md-sys-color-primary)",
                    }}
                  />
                )}
              </div>
              <span
                className={`text-[9px] font-mono-num transition-colors duration-150 ${
                  isHovered
                    ? "text-[var(--md-sys-color-primary)] font-bold"
                    : "text-[var(--md-sys-color-on-surface-variant)]"
                }`}
              >
                {i % 4 === 0 ? String(i).padStart(2, "0") : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
