import React from "react";
import type { DashboardSnapshot, PricingModelId } from "../types/telemetry";
import {
  estimateCostUsd,
  formatCompact,
  formatCost,
  formatExact,
  getAllPricingModels,
  getPricingModel,
} from "../lib/format";
import { MaterialIcon } from "./MaterialIcon";
import { RollingNumber } from "./RollingNumber";

interface KpiGridProps {
  snapshot: DashboardSnapshot;
  onChangePricing: (modelId: PricingModelId) => void;
}

export const KpiGrid: React.FC<KpiGridProps> = ({ snapshot, onChangePricing }) => {
  const { today, cache_hit_rate, settings } = snapshot;
  const powerSave = settings.power_save_motion;
  const customs = settings.custom_pricing_models;
  const allModels = getAllPricingModels(customs);
  const costUsd = estimateCostUsd(today, settings.pricing_model, customs);
  const pricing = getPricingModel(settings.pricing_model, customs);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* 1. Input Tokens */}
      <div
        className="m3-card m3-card-interactive animate-m3-enter p-4 flex flex-col justify-between gap-2.5"
        style={{ animationDelay: "60ms" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            Input Tokens
          </span>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
            <MaterialIcon name="bolt" size={17} />
          </div>
        </div>
        <RollingNumber
          value={today.input_tokens}
          format={formatCompact}
          powerSave={powerSave}
          className="text-[28px] leading-none font-bold tracking-tight text-[var(--md-sys-color-on-surface)]"
        />
        <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] flex items-center justify-between">
          <span>{formatExact(today.input_tokens)} tok</span>
          <span className="text-[var(--md-sys-color-primary)]">Zero-OCR</span>
        </div>
      </div>

      {/* 2. Cached Input */}
      <div
        className="m3-card m3-card-interactive animate-m3-enter p-4 flex flex-col justify-between gap-2.5"
        style={{ animationDelay: "100ms" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            Cached Input
          </span>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
            <MaterialIcon name="cached" size={17} />
          </div>
        </div>
        <RollingNumber
          value={today.cached_tokens}
          format={formatCompact}
          powerSave={powerSave}
          className="text-[28px] leading-none font-bold tracking-tight text-[var(--md-sys-color-on-surface)]"
        />
        <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] flex items-center justify-between">
          <span>KV Hit Rate</span>
          <span className="px-1.5 py-0.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold">
            {cache_hit_rate.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* 3. Output Tokens */}
      <div
        className="m3-card m3-card-interactive animate-m3-enter p-4 flex flex-col justify-between gap-2.5"
        style={{ animationDelay: "140ms" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            Output Tokens
          </span>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
            <MaterialIcon name="keyboard" size={17} />
          </div>
        </div>
        <RollingNumber
          value={today.output_tokens}
          format={formatCompact}
          powerSave={powerSave}
          className="text-[28px] leading-none font-bold tracking-tight text-[var(--md-sys-color-on-surface)]"
        />
        <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] flex items-center justify-between">
          <span>{formatExact(today.keystrokes)} keys</span>
          <span className="text-[var(--md-sys-color-tertiary)]">count-only</span>
        </div>
      </div>

      {/* 4. Equivalent API Cost */}
      <div
        className="m3-card m3-card-interactive animate-m3-enter p-4 flex flex-col justify-between gap-2.5"
        style={{ animationDelay: "180ms" }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            Est. API Cost
          </span>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-success)]">
            <MaterialIcon name="payments" size={17} />
          </div>
        </div>
        <RollingNumber
          value={costUsd}
          format={formatCost}
          powerSave={powerSave}
          className="text-[28px] leading-none font-bold tracking-tight text-[var(--md-sys-color-success)]"
        />
        <div className="flex items-center justify-between gap-1">
          <select
            value={pricing.id}
            onChange={(e) => onChangePricing(e.target.value as PricingModelId)}
            aria-label="参照模型费率"
            className="text-[11px] font-mono-num bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)] rounded-full px-2 py-0.5 border border-[var(--md-sys-color-outline-variant)] outline-none cursor-pointer max-w-full"
          >
            {allModels.map((m) => (
              <option
                key={m.id}
                value={m.id}
                className="bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]"
              >
                {m.label} · {m.tier}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
