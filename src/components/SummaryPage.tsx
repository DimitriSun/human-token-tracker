import React, { useEffect, useRef, useState } from "react";
import type {
  CustomPricingModel,
  HeatmapCell,
  PricingModelId,
  SummaryPeriod,
  SummaryStats,
} from "../types/telemetry";
import { getSummaryStats } from "../lib/tauri";
import { estimateCostUsd, formatCompact, formatCost, formatExact } from "../lib/format";
import { MaterialIcon } from "./MaterialIcon";

interface SummaryPageProps {
  pricingModel: PricingModelId;
  customModels?: CustomPricingModel[];
  refreshTrigger: number;
}

type Granularity = "daily" | "weekly" | "monthly";

export const SummaryPage: React.FC<SummaryPageProps> = ({
  pricingModel,
  customModels,
  refreshTrigger,
}) => {
  const [stats, setStats] = useState<SummaryStats | null>(null);
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [hoveredBar, setHoveredBar] = useState<SummaryPeriod | null>(null);
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  const barLeaveTimer = useRef<number | null>(null);
  const cellLeaveTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    getSummaryStats()
      .then((res) => {
        if (active) setStats(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  useEffect(() => {
    return () => {
      if (barLeaveTimer.current !== null) window.clearTimeout(barLeaveTimer.current);
      if (cellLeaveTimer.current !== null) window.clearTimeout(cellLeaveTimer.current);
    };
  }, []);

  if (!stats) {
    return (
      <div className="m3-card p-10 text-center text-xs font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
        Loading Carbon Analytics...
      </div>
    );
  }

  const periods =
    granularity === "daily"
      ? stats.daily
      : granularity === "weekly"
        ? stats.weekly
        : stats.monthly;

  const maxPeriod = Math.max(100, ...periods.map((p) => p.total_tokens));
  const allTimeRaw =
    stats.total_all_time.input_tokens +
    stats.total_all_time.cached_tokens +
    stats.total_all_time.output_tokens +
    stats.total_all_time.vision_tokens +
    stats.total_all_time.thinking_tokens;
  const allTimeCost = estimateCostUsd(stats.total_all_time, pricingModel, customModels);

  // Organize heatmap into columns of 7 days (Mon..Sun)
  const columns: HeatmapCell[][] = [];
  for (let i = 0; i < stats.heatmap.length; i += 7) {
    columns.push(stats.heatmap.slice(i, i + 7));
  }

  const heatColor = (level: number) => {
    switch (level) {
      case 1:
        return "color-mix(in srgb, var(--md-sys-color-primary) 26%, var(--md-sys-color-surface-container-highest))";
      case 2:
        return "color-mix(in srgb, var(--md-sys-color-primary) 50%, var(--md-sys-color-surface-container-highest))";
      case 3:
        return "color-mix(in srgb, var(--md-sys-color-primary) 78%, var(--md-sys-color-surface-container-highest))";
      case 4:
        return "var(--md-sys-color-primary)";
      default:
        return "var(--md-sys-color-surface-container-highest)";
    }
  };

  return (
    <div className="space-y-4">
      {/* Top 4 Lifetime KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="m3-card animate-m3-enter p-4">
          <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">累计总 Token</div>
          <div className="text-2xl font-bold font-mono-num text-[var(--md-sys-color-primary)] mt-1">
            {formatCompact(allTimeRaw)}
          </div>
          <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] mt-1">
            等效账单 {formatCost(allTimeCost)}
          </div>
        </div>

        <div className="m3-card animate-m3-enter p-4" style={{ animationDelay: "40ms" }}>
          <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">日均吞吐量</div>
          <div className="text-2xl font-bold font-mono-num text-[var(--md-sys-color-on-surface)] mt-1">
            {formatCompact(stats.avg_daily_tokens)}
          </div>
          <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] mt-1">
            活跃记录 {stats.active_days} 天
          </div>
        </div>

        <div className="m3-card animate-m3-enter p-4" style={{ animationDelay: "80ms" }}>
          <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">单日历史峰值</div>
          <div className="text-2xl font-bold font-mono-num text-[var(--md-sys-color-secondary)] mt-1">
            {formatCompact(stats.peak_day_tokens)}
          </div>
          <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] mt-1">
            日期 {stats.peak_day_date}
          </div>
        </div>

        <div className="m3-card animate-m3-enter p-4" style={{ animationDelay: "120ms" }}>
          <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">累计输出 / 缓存</div>
          <div className="text-2xl font-bold font-mono-num text-[var(--md-sys-color-tertiary)] mt-1">
            {formatCompact(stats.total_all_time.output_tokens)}
          </div>
          <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] mt-1">
            Cached {formatCompact(stats.total_all_time.cached_tokens)}
          </div>
        </div>
      </section>

      {/* Carbon Contribution Heatmap (26 weeks) */}
      <section className="m3-card animate-m3-enter p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <MaterialIcon name="calendar" size={18} className="text-[var(--md-sys-color-primary)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                Carbon Activity Heatmap（近 26 周热力图）
              </h3>
              <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                每一格代表一天的碳基 Token 算力强度
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[10px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((lv) => (
              <span
                key={lv}
                className="w-3 h-3 rounded-[4px]"
                style={{ backgroundColor: heatColor(lv) }}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        {/* Buffered Heatmap Readout */}
        <div className="h-6 px-3 rounded-full bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]/40 flex items-center justify-between text-[11px] font-mono-num">
          {hoveredCell ? (
            <>
              <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                {hoveredCell.date}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-[var(--md-sys-color-primary)]">
                  IN {formatCompact(hoveredCell.input_tokens)}
                </span>
                <span className="text-[var(--md-sys-color-secondary)]">
                  CACHE {formatCompact(hoveredCell.cached_tokens)}
                </span>
                <span className="text-[var(--md-sys-color-tertiary)]">
                  OUT {formatCompact(hoveredCell.output_tokens)}
                </span>
                <span className="font-bold text-[var(--md-sys-color-on-surface)]">
                  TOTAL {formatExact(hoveredCell.total_tokens)}
                </span>
              </div>
            </>
          ) : (
            <span className="text-[var(--md-sys-color-on-surface-variant)]">
              悬停热力图方格查看单日 Token 汇总明细
            </span>
          )}
        </div>

        {/* 26x7 Grid */}
        <div
          className="overflow-x-auto pb-1"
          onMouseLeave={() => {
            cellLeaveTimer.current = window.setTimeout(() => setHoveredCell(null), 160);
          }}
        >
          <div className="inline-flex gap-1.5 items-start">
            <div className="flex flex-col justify-between gap-1.5 pr-1 text-[9px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] h-[116px] py-0.5">
              <span>Mon</span>
              <span>Wed</span>
              <span>Fri</span>
              <span>Sun</span>
            </div>
            {columns.map((col, ci) => (
              <div key={ci} className="flex flex-col gap-1.5">
                {col.map((cell) => {
                  const isActive = hoveredCell?.date === cell.date;
                  return (
                    <div
                      key={cell.date}
                      onMouseEnter={() => {
                        if (cellLeaveTimer.current !== null) {
                          window.clearTimeout(cellLeaveTimer.current);
                          cellLeaveTimer.current = null;
                        }
                        setHoveredCell(cell);
                      }}
                      className="w-3.5 h-3.5 rounded-[4px] cursor-pointer transition-transform duration-150"
                      style={{
                        backgroundColor: heatColor(cell.level),
                        transform: isActive ? "scale(1.28)" : "scale(1)",
                        outline: isActive ? "1.5px solid var(--md-sys-color-on-surface)" : "none",
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Day / Week / Month Breakdown Card */}
      <section className="m3-card animate-m3-enter p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              按日 / 周 / 月汇总统计
            </h3>
            <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
              {granularity === "daily"
                ? "近 14 天每日碳基 Token 汇总"
                : granularity === "weekly"
                  ? "近 12 周每周碳基 Token 汇总"
                  : "近 12 个月每月碳基 Token 汇总"}
            </p>
          </div>

          {/* M3 Segmented Switch */}
          <div className="inline-flex p-1 rounded-full bg-[var(--md-sys-color-surface-container-highest)] gap-1">
            {(
              [
                { id: "daily" as const, label: "按日" },
                { id: "weekly" as const, label: "按周" },
                { id: "monthly" as const, label: "按月" },
              ] as const
            ).map((g) => {
              const active = granularity === g.id;
              return (
                <button
                  key={g.id}
                  onClick={() => {
                    setGranularity(g.id);
                    setHoveredBar(null);
                  }}
                  className={`m3-btn px-3.5 py-1 text-xs ${
                    active
                      ? "bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] font-semibold"
                      : "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]"
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Buffered Hover Bar Readout */}
        <div className="h-6 px-3 rounded-full bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]/40 flex items-center justify-between text-[11px] font-mono-num">
          {hoveredBar ? (
            <>
              <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                {hoveredBar.key}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-[var(--md-sys-color-primary)]">
                  IN {formatCompact(hoveredBar.input_tokens)}
                </span>
                <span className="text-[var(--md-sys-color-secondary)]">
                  CACHE {formatCompact(hoveredBar.cached_tokens)}
                </span>
                <span className="text-[var(--md-sys-color-tertiary)]">
                  OUT {formatCompact(hoveredBar.output_tokens)}
                </span>
                <span className="font-bold text-[var(--md-sys-color-on-surface)]">
                  TOTAL {formatCompact(hoveredBar.total_tokens)}
                </span>
              </div>
            </>
          ) : (
            <span className="text-[var(--md-sys-color-on-surface-variant)]">
              悬停柱状图查看明细 · 峰值 {formatCompact(maxPeriod)}
            </span>
          )}
        </div>

        {/* Stacked Bar Chart */}
        <div
          onMouseLeave={() => {
            barLeaveTimer.current = window.setTimeout(() => setHoveredBar(null), 160);
          }}
          className="h-40 flex items-end gap-1.5 pt-2 px-1"
        >
          {periods.map((p) => {
            const hPct = p.total_tokens > 0 ? Math.max(6, (p.total_tokens / maxPeriod) * 100) : 2;
            const inS = p.total_tokens > 0 ? (p.input_tokens / p.total_tokens) * 100 : 0;
            const caS = p.total_tokens > 0 ? (p.cached_tokens / p.total_tokens) * 100 : 0;
            const ovS =
              p.total_tokens > 0
                ? ((p.output_tokens + p.vision_tokens + p.thinking_tokens) / p.total_tokens) * 100
                : 0;
            const isHovered = hoveredBar?.key === p.key;

            return (
              <div
                key={p.key}
                onMouseEnter={() => {
                  if (barLeaveTimer.current !== null) {
                    window.clearTimeout(barLeaveTimer.current);
                    barLeaveTimer.current = null;
                  }
                  setHoveredBar(p);
                }}
                className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 cursor-pointer"
              >
                <div
                  className="w-full max-w-[26px] rounded-t-lg rounded-b-sm overflow-hidden flex flex-col justify-end"
                  style={{
                    height: `${hPct}%`,
                    transform: isHovered ? "scaleY(1.05)" : "scaleY(1)",
                    transformOrigin: "bottom",
                    backgroundColor:
                      p.total_tokens === 0
                        ? "var(--md-sys-color-surface-container-highest)"
                        : "transparent",
                    opacity: hoveredBar && !isHovered ? 0.68 : 1,
                    transition: "transform 200ms var(--m3-spring-spatial-fast), opacity 180ms ease",
                  }}
                >
                  {ovS > 0 && (
                    <div style={{ height: `${ovS}%`, backgroundColor: "var(--md-sys-color-tertiary)" }} />
                  )}
                  {caS > 0 && (
                    <div style={{ height: `${caS}%`, backgroundColor: "var(--md-sys-color-secondary)" }} />
                  )}
                  {inS > 0 && (
                    <div style={{ height: `${inS}%`, backgroundColor: "var(--md-sys-color-primary)" }} />
                  )}
                </div>
                <span className="text-[10px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                  {p.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Clean Summary Table (most recent first) */}
        <div className="rounded-2xl overflow-hidden border border-[var(--md-sys-color-outline-variant)]/50 bg-[var(--md-sys-color-surface-container-lowest)]">
          <div className="grid grid-cols-6 px-3.5 py-2 text-[10.5px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] border-b border-[var(--md-sys-color-outline-variant)]/40">
            <span>周期</span>
            <span className="text-right">INPUT</span>
            <span className="text-right">CACHED</span>
            <span className="text-right">OUTPUT</span>
            <span className="text-right">TOTAL</span>
            <span className="text-right">EST. COST</span>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-[var(--md-sys-color-outline-variant)]/30">
            {[...periods].reverse().map((p) => {
              const est = estimateCostUsd(
                {
                  input_tokens: p.input_tokens,
                  cached_tokens: p.cached_tokens,
                  output_tokens: p.output_tokens,
                  vision_tokens: p.vision_tokens,
                  thinking_tokens: p.thinking_tokens,
                  tool_calls: 0,
                  system_prompt_filtered: 0,
                  keystrokes: 0,
                },
                pricingModel,
                customModels
              );
              return (
                <div
                  key={p.key}
                  className="grid grid-cols-6 px-3.5 py-2 text-xs font-mono-num hover:bg-[var(--md-sys-color-surface-container)]/60"
                >
                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">{p.key}</span>
                  <span className="text-right text-[var(--md-sys-color-primary)]">
                    {formatCompact(p.input_tokens)}
                  </span>
                  <span className="text-right text-[var(--md-sys-color-secondary)]">
                    {formatCompact(p.cached_tokens)}
                  </span>
                  <span className="text-right text-[var(--md-sys-color-tertiary)]">
                    {formatCompact(p.output_tokens)}
                  </span>
                  <span className="text-right font-semibold text-[var(--md-sys-color-on-surface)]">
                    {formatCompact(p.total_tokens)}
                  </span>
                  <span className="text-right text-[var(--md-sys-color-success)]">
                    {formatCost(est)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
