import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/global.css";
import { useTelemetry } from "./hooks/useTelemetry";
import { formatCompact } from "./lib/format";
import { openMainWindow, startWindowDrag } from "./lib/tauri";
import { RollingNumber } from "./components/RollingNumber";
import { MaterialIcon } from "./components/MaterialIcon";

const HudPill: React.FC = () => {
  const { snapshot } = useTelemetry();

  if (!snapshot) {
    return null;
  }

  const { today, cache_hit_rate, quota_5h, status, settings } = snapshot;
  const powerSave = settings.power_save_motion;
  const pct5h = Math.min(100, Math.max(0, quota_5h.pct));

  const dotColor =
    status === "RATE_LIMITED" || quota_5h.exceeded
      ? "var(--md-sys-color-error)"
      : status === "PAUSED"
        ? "var(--md-sys-color-warning)"
        : status === "REASONING"
          ? "var(--md-sys-color-primary)"
          : status === "IDLE"
            ? "var(--md-sys-color-outline)"
            : "var(--md-sys-color-success)";

  const barColor = quota_5h.exceeded
    ? "var(--md-sys-color-error)"
    : pct5h >= 80
      ? "var(--md-sys-color-warning)"
      : "var(--md-sys-color-primary)";

  return (
    <div
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        startWindowDrag();
      }}
      onDoubleClick={() => openMainWindow()}
      className="w-screen h-screen p-1 flex items-center justify-center cursor-grab active:cursor-grabbing"
    >
      <div className="relative w-full h-10 rounded-full bg-[var(--md-sys-color-surface-container-high)]/95 border border-[var(--md-sys-color-outline-variant)] shadow-lg px-3 flex items-center justify-between gap-2 overflow-hidden">
        {/* Status Indicator + Drag Grip */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`w-2 h-2 rounded-full ${
              status === "ACTIVE" || status === "REASONING" ? "animate-m3-pulse" : ""
            }`}
            style={{ backgroundColor: dotColor }}
          />
          <span className="text-[10px] font-mono-num font-bold tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
            {quota_5h.exceeded ? "429" : status === "REASONING" ? "THK" : "HTT"}
          </span>
        </div>

        {/* Live Telemetry Counters */}
        <div className="flex items-center gap-2.5 text-[11.5px] font-mono-num">
          <span className="flex items-center gap-1">
            <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">IN</span>
            <RollingNumber
              value={today.input_tokens}
              format={formatCompact}
              powerSave={powerSave}
              className="font-semibold text-[var(--md-sys-color-primary)]"
            />
          </span>

          <span className="text-[var(--md-sys-color-outline-variant)]">·</span>

          <span className="flex items-center gap-1">
            <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">HIT</span>
            <span className="font-semibold text-[var(--md-sys-color-secondary)]">
              {cache_hit_rate.toFixed(0)}%
            </span>
          </span>

          <span className="text-[var(--md-sys-color-outline-variant)]">·</span>

          <span className="flex items-center gap-1">
            <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">OUT</span>
            <RollingNumber
              value={today.output_tokens}
              format={formatCompact}
              powerSave={powerSave}
              className="font-semibold text-[var(--md-sys-color-tertiary)]"
            />
          </span>

          <span className="text-[var(--md-sys-color-outline-variant)]">·</span>

          <span className="flex items-center gap-1">
            <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">5H</span>
            <span className="font-semibold" style={{ color: barColor }}>
              {pct5h.toFixed(0)}%
            </span>
          </span>
        </div>

        {/* Open Console Button */}
        <button
          onClick={() => openMainWindow()}
          title="打开主控制台"
          className="m3-btn w-6 h-6 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]"
        >
          <MaterialIcon name="open" size={13} />
        </button>

        {/* Bottom Micro 5h Limit Progress Rim */}
        <div className="absolute bottom-0 left-3 right-3 h-[2px] bg-[var(--md-sys-color-outline-variant)]/40 overflow-hidden rounded-full">
          <div
            className="h-full w-full origin-left"
            style={{
              backgroundColor: barColor,
              transform: `scaleX(${pct5h / 100})`,
              transition: "transform 420ms var(--m3-spring-spatial-default)",
            }}
          />
        </div>
      </div>
    </div>
  );
};

ReactDOM.createRoot(document.getElementById("hud-root")!).render(
  <React.StrictMode>
    <HudPill />
  </React.StrictMode>
);
