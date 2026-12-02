import React from "react";
import type { DashboardSnapshot } from "../types/telemetry";
import { formatCompact } from "../lib/format";
import { MaterialIcon } from "./MaterialIcon";

interface ExtrasStripProps {
  snapshot: DashboardSnapshot;
}

export const ExtrasStrip: React.FC<ExtrasStripProps> = ({ snapshot }) => {
  const { today, tps_current, last_scan_ms } = snapshot;

  const pills = [
    {
      icon: "visibility" as const,
      label: "Vision",
      value: formatCompact(today.vision_tokens),
      hint: "多模态视觉区域估算",
      accent: "var(--md-sys-color-tertiary)",
    },
    {
      icon: "psychology" as const,
      label: "Thinking",
      value: formatCompact(today.thinking_tokens),
      hint: "15~75s 停顿深度思考",
      accent: "var(--md-sys-color-primary)",
    },
    {
      icon: "build" as const,
      label: "Tool Calls",
      value: String(today.tool_calls),
      hint: "Ctrl+C / V / F / Alt+Tab",
      accent: "var(--md-sys-color-secondary)",
    },
    {
      icon: "shield" as const,
      label: "Sys Prompt Filtered",
      value: `${today.system_prompt_filtered} lines`,
      hint: "自动过滤固定菜单/顶栏",
      accent: "var(--md-sys-color-on-surface-variant)",
    },
    {
      icon: "bolt" as const,
      label: "Throughput",
      value: `${tps_current.toFixed(1)} tok/s`,
      hint: `上次笔画扫描 ${last_scan_ms.toFixed(1)}ms`,
      accent: "var(--md-sys-color-success)",
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pills.map((p) => (
        <div
          key={p.label}
          title={p.hint}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container-low)] text-xs transition-transform duration-200 hover:-translate-y-0.5"
          style={{ boxShadow: "var(--card-shadow)" }}
        >
          <MaterialIcon name={p.icon} size={14} className="opacity-90" />
          <span className="text-[var(--md-sys-color-on-surface-variant)]">{p.label}</span>
          <span className="font-mono-num font-semibold" style={{ color: p.accent }}>
            {p.value}
          </span>
        </div>
      ))}
    </div>
  );
};
