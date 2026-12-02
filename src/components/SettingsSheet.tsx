import React, { useEffect, useRef, useState } from "react";
import type {
  AppSettings,
  CustomPricingModel,
  PricingModelId,
  ThemeMode,
  ThemeSeed,
  WeekMode,
} from "../types/telemetry";
import { getAllPricingModels } from "../lib/format";
import { MaterialIcon } from "./MaterialIcon";

interface SettingsSheetProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<unknown>;
  onResetToday: () => Promise<void>;
}

const THEMES: {
  id: ThemeSeed;
  label: string;
  desc: string;
  swatch: string;
  fontSample: string;
}[] = [
  {
    id: "default",
    label: "默认外观",
    desc: "Inter + JetBrains Mono · 青蓝 M3",
    swatch: "#6ae2f5",
    fontSample: "Default",
  },
  {
    id: "codex",
    label: "Codex 外观",
    desc: "IBM Plex Mono · 极简工程暗黑/高亮",
    swatch: "#10a37f",
    fontSample: "0xCODEX",
  },
  {
    id: "claude",
    label: "Claude 外观",
    desc: "Newsreader 衬线 · 暖陶土与羊皮纸",
    swatch: "#d97757",
    fontSample: "Editorial",
  },
  {
    id: "antigravity",
    label: "Antigravity 外观",
    desc: "Space Grotesk · 未来深空光晕",
    swatch: "#6ea8fe",
    fontSample: "AGY 2.0",
  },
];

function normalizeSeed(seed?: string): ThemeSeed {
  if (seed === "codex" || seed === "emerald") return "codex";
  if (seed === "claude" || seed === "amber") return "claude";
  if (seed === "antigravity" || seed === "blue") return "antigravity";
  return "default";
}

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  settings,
  onClose,
  onSave,
  onResetToday,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [excludedText, setExcludedText] = useState(settings.excluded_apps.join(", "));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showAddPrice, setShowAddPrice] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newIn, setNewIn] = useState("2.0");
  const [newCache, setNewCache] = useState("0.2");
  const [newOut, setNewOut] = useState("10.0");
  const [newVis, setNewVis] = useState("2.0");
  const wasOpenRef = useRef(false);

  // Only sync draft from props when the sheet transitions closed -> open!
  // Prevents background 1s telemetry ticks from snapping user edits back.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(settings);
      setExcludedText(settings.excluded_apps.join(", "));
      setShowAddPrice(false);
      setSaveError(null);
    }
    wasOpenRef.current = open;
  }, [open, settings]);

  if (!open) return null;

  const buildPendingCustomModel = (): CustomPricingModel | null => {
    const label = newLabel.trim();
    if (!showAddPrice || !label) return null;
    return {
      id: `custom-${Date.now()}`,
      label,
      input_per_1m: Math.max(0, parseFloat(newIn) || 0),
      cached_per_1m: Math.max(0, parseFloat(newCache) || 0),
      output_per_1m: Math.max(0, parseFloat(newOut) || 0),
      vision_per_1m: Math.max(0, parseFloat(newVis) || 0),
    };
  };

  const previewTheme = (mode: ThemeMode, seed: ThemeSeed) => {
    const root = document.documentElement;
    root.setAttribute("data-theme", mode);
    root.setAttribute("data-seed", seed);
    root.classList.toggle("dark", mode === "dark");
  };

  const handleCancel = () => {
    // Restore persisted theme if user cancels without saving
    previewTheme(settings.theme_mode ?? "dark", settings.theme_seed);
    onClose();
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const cleanedExcluded = excludedText
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const pendingCustom = buildPendingCustomModel();
      const nextCustomModels = pendingCustom
        ? [...(draft.custom_pricing_models ?? []), pendingCustom]
        : (draft.custom_pricing_models ?? []);
      const nextPricingModel = pendingCustom ? pendingCustom.id : draft.pricing_model;

      await onSave({
        ...draft,
        custom_pricing_models: nextCustomModels,
        pricing_model: nextPricingModel,
        limit_5h: Math.max(1000, Math.round(draft.limit_5h)),
        limit_week: Math.max(5000, Math.round(draft.limit_week)),
        context_window: Math.max(4000, Math.round(draft.context_window)),
        excluded_apps: cleanedExcluded,
      });
      setNewLabel("");
      setShowAddPrice(false);
      onClose();
    } catch (e) {
      setSaveError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={handleCancel} />
      <aside className="relative w-full max-w-[430px] h-full bg-[var(--md-sys-color-surface-container)] border-l border-[var(--md-sys-color-outline-variant)] shadow-2xl flex flex-col animate-m3-enter">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--md-sys-color-outline-variant)]/70 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
              Console Parameters
            </h2>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              自定义 5h / Week 限额、深浅外观与低功耗行为
            </p>
          </div>
          <button
            onClick={handleCancel}
            className="m3-btn w-9 h-9 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]"
          >
            <MaterialIcon name="close" size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Appearance: Light / Dark + Dynamic Seed */}
          <section className="space-y-3">
            <h3 className="text-xs font-mono-num uppercase tracking-wider text-[var(--md-sys-color-primary)]">
              Workspace Theme
            </h3>

            {/* Light / Dark Segmented Control */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "dark" as const, label: "深色模式", icon: "moon" as const },
                  { id: "light" as const, label: "浅色模式", icon: "sun" as const },
                ] as const
              ).map((m) => {
                const active = (draft.theme_mode ?? "dark") === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, theme_mode: m.id }));
                      previewTheme(m.id, normalizeSeed(draft.theme_seed));
                    }}
                    className={`m3-btn py-2.5 text-xs ${
                      active
                        ? "bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-semibold"
                        : "bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)]"
                    }`}
                    style={{ boxShadow: "var(--card-shadow)" }}
                  >
                    <MaterialIcon name={m.icon} size={16} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* AI Workspace Themes */}
            <div className="space-y-2.5">
              {THEMES.map((t) => {
                const active = normalizeSeed(draft.theme_seed) === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, theme_seed: t.id }));
                      previewTheme(draft.theme_mode ?? "dark", t.id);
                    }}
                    className={`m3-btn w-full justify-between px-4 py-3 rounded-2xl text-left ${
                      active
                        ? "bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-semibold"
                        : "bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)]"
                    }`}
                    style={{ boxShadow: "var(--card-shadow)" }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <div className="min-w-0 text-left">
                        <div className="text-xs font-semibold leading-snug">{t.label}</div>
                        <div className="text-[11px] opacity-75 truncate mt-0.5">{t.desc}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-num opacity-80 shrink-0 pl-2">
                      {t.fontSample}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Quotas */}
          <section className="space-y-3.5">
            <h3 className="text-xs font-mono-num uppercase tracking-wider text-[var(--md-sys-color-primary)]">
              Biological Quotas
            </h3>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">5h Limit（5 小时滚动限额）</span>
                <span className="font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                  默认 150,000
                </span>
              </div>
              <input
                type="number"
                step={10000}
                min={1000}
                value={draft.limit_5h}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, limit_5h: Number(e.target.value) || 0 }))
                }
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Week Limit（周限额）</span>
                <span className="font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                  默认 1,200,000
                </span>
              </div>
              <input
                type="number"
                step={50000}
                min={5000}
                value={draft.limit_week}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, limit_week: Number(e.target.value) || 0 }))
                }
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]"
              />
            </label>

            <div className="flex items-center gap-2">
              {(["rolling", "calendar"] as WeekMode[]).map((mode) => {
                const active = draft.week_mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, week_mode: mode }))}
                    className={`m3-btn flex-1 py-2 text-xs border ${
                      active
                        ? "bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] border-[var(--md-sys-color-primary)]/40"
                        : "bg-transparent text-[var(--md-sys-color-on-surface-variant)] border-[var(--md-sys-color-outline-variant)]"
                    }`}
                  >
                    {mode === "rolling" ? "过去 7 天滚动窗口" : "自然周（周一 00:00 重置）"}
                  </button>
                );
              })}
            </div>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Context Window（单日上下文上限）</span>
                <div className="flex gap-1.5">
                  {[128000, 200000, 1000000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, context_window: preset }))
                      }
                      className="text-[10px] font-mono-num px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-primary)] cursor-pointer"
                    >
                      {preset === 1000000 ? "1M" : `${preset / 1000}k`}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                step={8000}
                min={4000}
                value={draft.context_window}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    context_window: Number(e.target.value) || 0,
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-sm text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]"
              />
            </label>
          </section>

          {/* Pricing Model + Custom Pricing Tiers */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono-num uppercase tracking-wider text-[var(--md-sys-color-primary)]">
                Equivalent API Pricing ($ / 1M tok)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddPrice((v) => !v)}
                className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] cursor-pointer hover:brightness-110"
              >
                {showAddPrice ? "收起" : "+ 自定义价格"}
              </button>
            </div>

            <select
              value={draft.pricing_model}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  pricing_model: e.target.value as PricingModelId,
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] text-sm text-[var(--md-sys-color-on-surface)] outline-none"
            >
              {getAllPricingModels(draft.custom_pricing_models).map((m) => (
                <option
                  key={m.id}
                  value={m.id}
                  className="bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]"
                >
                  {m.label} [{m.tier}] · ${m.inputPer1M} in / ${m.outputPer1M} out
                </option>
              ))}
            </select>

            {showAddPrice && (
              <div className="p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)] space-y-2.5">
                <input
                  type="text"
                  placeholder="模型名称（如：My Custom 1.0）"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] text-xs text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]"
                />
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="space-y-1">
                    <span className="font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                      Input $/1M
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newIn}
                      onChange={(e) => setNewIn(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                      Cached $/1M
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newCache}
                      onChange={(e) => setNewCache(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                      Output $/1M
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newOut}
                      onChange={(e) => setNewOut(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                      Vision $/1M
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newVis}
                      onChange={(e) => setNewVis(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-xs outline-none"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const created = buildPendingCustomModel();
                    if (!created) return;
                    const nextCustom = [...(draft.custom_pricing_models ?? []), created];
                    const nextDraft: AppSettings = {
                      ...draft,
                      custom_pricing_models: nextCustom,
                      pricing_model: created.id,
                    };
                    setDraft(nextDraft);
                    setNewLabel("");
                    setShowAddPrice(false);
                    try {
                      // Persist immediately so Est. API Cost dropdown shows it right away even without clicking Save
                      await onSave({
                        ...settings,
                        custom_pricing_models: nextCustom,
                        pricing_model: created.id,
                      });
                    } catch (e) {
                      setSaveError(String(e));
                    }
                  }}
                  className="m3-btn m3-btn-tonal w-full py-2 text-xs font-semibold"
                >
                  添加并保存此挡位
                </button>
              </div>
            )}

            {(draft.custom_pricing_models ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {draft.custom_pricing_models.map((cm) => (
                  <span
                    key={cm.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-highest)] text-[11px] font-mono-num"
                  >
                    <span>
                      {cm.label} (${cm.input_per_1m}/${cm.output_per_1m})
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const remaining = (draft.custom_pricing_models ?? []).filter(
                          (x) => x.id !== cm.id
                        );
                        const nextModel =
                          draft.pricing_model === cm.id ? "neon" : draft.pricing_model;
                        setDraft((prev) => ({
                          ...prev,
                          custom_pricing_models: remaining,
                          pricing_model: nextModel,
                        }));
                        try {
                          await onSave({
                            ...settings,
                            custom_pricing_models: remaining,
                            pricing_model:
                              settings.pricing_model === cm.id ? "neon" : settings.pricing_model,
                          });
                        } catch (e) {
                          setSaveError(String(e));
                        }
                      }}
                      className="hover:text-[var(--md-sys-color-error)] cursor-pointer"
                      title="删除此自定义挡位"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* System Toggles */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-mono-num uppercase tracking-wider text-[var(--md-sys-color-primary)]">
              System & Efficiency
            </h3>
            {[
              {
                key: "hud_visible" as const,
                title: "显示 Mini HUD 桌面悬浮胶囊",
                desc: "在桌面角落实时跳动 Token 与 5h 额度",
              },
              {
                key: "hud_click_through" as const,
                title: "Mini HUD 鼠标穿透",
                desc: "开启后浮窗不拦截任何鼠标点击（可在控制台关闭）",
              },
              {
                key: "autostart" as const,
                title: "开机自动启动追踪",
                desc: "写入当前用户启动项，开机即自动计数",
              },
              {
                key: "power_save_motion" as const,
                title: "极简省电模式（关闭弹簧与微动效）",
                desc: "轻薄本长续航推荐，数字直接切换",
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 cursor-pointer"
              >
                <div>
                  <div className="text-xs font-medium text-[var(--md-sys-color-on-surface)]">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                    {item.desc}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft[item.key]}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[var(--md-sys-color-primary)] cursor-pointer shrink-0"
                />
              </label>
            ))}
          </section>

          {/* Excluded Apps */}
          <section className="space-y-2">
            <h3 className="text-xs font-mono-num uppercase tracking-wider text-[var(--md-sys-color-primary)]">
              Excluded Processes（忽略进程）
            </h3>
            <textarea
              rows={3}
              value={excludedText}
              onChange={(e) => setExcludedText(e.target.value)}
              placeholder="cs2.exe, valorant.exe, vlc.exe"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-highest)] border border-[var(--md-sys-color-outline-variant)] font-mono-num text-xs text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)]"
            />
          </section>

          {/* Danger Zone */}
          <section className="pt-2 border-t border-[var(--md-sys-color-outline-variant)]/60">
            <button
              type="button"
              onClick={async () => {
                await onResetToday();
                onClose();
              }}
              className="m3-btn w-full py-2.5 text-xs bg-[var(--md-sys-color-error-container)]/60 text-[var(--md-sys-color-on-error-container)] hover:bg-[var(--md-sys-color-error-container)]"
            >
              <MaterialIcon name="refresh" size={16} />
              清空今日计数与当日行指纹缓存
            </button>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--md-sys-color-outline-variant)]/70 space-y-2">
          {saveError && (
            <div className="text-[11px] font-mono-num text-[var(--md-sys-color-error)]">
              保存失败: {saveError}
            </div>
          )}
          <div className="flex items-center justify-end gap-2.5">
            <button onClick={handleCancel} className="m3-btn m3-btn-outlined px-4 py-2 text-xs">
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="m3-btn m3-btn-filled px-5 py-2 text-xs font-semibold"
            >
              <MaterialIcon name="check" size={16} />
              {saving ? "保存中..." : "保存生效"}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
