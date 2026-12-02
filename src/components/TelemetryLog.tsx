import React from "react";
import type { TelemetryLogEntry } from "../types/telemetry";

interface TelemetryLogProps {
  logs: TelemetryLogEntry[];
  compact?: boolean;
}

const KIND_COLORS: Record<string, string> = {
  INGEST: "var(--md-sys-color-primary)",
  OUTPUT: "var(--md-sys-color-tertiary)",
  VISION: "var(--md-sys-color-warning)",
  TOOL: "var(--md-sys-color-secondary)",
  STATE: "var(--md-sys-color-success)",
  MANUAL: "var(--md-sys-color-primary)",
  LIMIT: "var(--md-sys-color-error)",
  SYSTEM: "var(--md-sys-color-on-surface-variant)",
};

export const TelemetryLog: React.FC<TelemetryLogProps> = ({ logs, compact = false }) => {
  return (
    <div className="m3-card animate-m3-enter p-4 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
            Live Telemetry Stream
          </h3>
          <span className="text-[10px] font-mono-num px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-primary)]">
            ZERO-RETENTION
          </span>
        </div>
        <span className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
          {logs.length} events
        </span>
      </div>

      <div
        className={`rounded-2xl bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]/50 p-3 font-mono-num text-[11.5px] overflow-y-auto space-y-1.5 ${
          compact ? "max-h-44" : "max-h-[420px]"
        }`}
      >
        {logs.length === 0 ? (
          <div className="text-[var(--md-sys-color-on-surface-variant)] py-6 text-center">
            [BOOT] Listening for scroll, window switch, and keystroke telemetry...
          </div>
        ) : (
          logs.map((entry) => (
            <div
              key={entry.id}
              className="flex items-baseline gap-2 leading-relaxed hover:bg-[var(--md-sys-color-surface-container)]/70 px-1.5 py-0.5 rounded-lg"
            >
              <span className="text-[var(--md-sys-color-outline)] shrink-0">
                [{entry.time}]
              </span>
              <span
                className="font-bold w-14 shrink-0"
                style={{ color: KIND_COLORS[entry.kind] ?? "var(--md-sys-color-on-surface)" }}
              >
                {entry.kind}
              </span>
              <span className="text-[var(--md-sys-color-on-surface-variant)] shrink-0 max-w-[120px] truncate">
                {entry.app}
              </span>
              <span className="text-[var(--md-sys-color-on-surface)] flex-1 truncate">
                {entry.message}
              </span>
              {entry.latency_ms !== null && (
                <span className="text-[var(--md-sys-color-outline)] shrink-0">
                  {entry.latency_ms.toFixed(1)}ms
                </span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
