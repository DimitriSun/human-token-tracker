import React, { useEffect, useRef, useState } from "react";
import { useTelemetry } from "./hooks/useTelemetry";
import { formatUptime, getCarbonDiagnosis } from "./lib/format";
import type { ThemeSeed } from "./types/telemetry";
import { MaterialIcon } from "./components/MaterialIcon";
import { QuotaCard } from "./components/QuotaCard";
import { KpiGrid } from "./components/KpiGrid";
import { ExtrasStrip } from "./components/ExtrasStrip";
import { RateLimitBanner } from "./components/RateLimitBanner";
import { HourlyChart } from "./components/HourlyChart";
import { TopAppsCard } from "./components/TopAppsCard";
import { TelemetryLog } from "./components/TelemetryLog";
import { SummaryPage } from "./components/SummaryPage";
import { ResetQuotaPage } from "./components/ResetQuotaPage";
import { SettingsSheet } from "./components/SettingsSheet";
import { ShareReceiptModal } from "./components/ShareReceiptModal";
import { DebugInspectorModal } from "./components/DebugInspectorModal";
import appIconUrl from "./assets/app-icon.png";

type NavTab = "overview" | "summary" | "reset" | "stream";

const THEME_OPTIONS: { id: ThemeSeed; label: string }[] = [
  { id: "codex", label: "Codex" },
  { id: "claude", label: "Claude" },
  { id: "antigravity", label: "Antigravity" },
];

function resolveSeed(seed?: string): ThemeSeed {
  if (seed === "codex" || seed === "emerald") return "codex";
  if (seed === "claude" || seed === "amber") return "claude";
  return "antigravity";
}

export const App: React.FC = () => {
  const {
    snapshot,
    loading,
    saveSettings,
    onTogglePause,
    onToggleHud,
    onResetToday,
    onResetQuotas,
  } = useTelemetry();

  const [tab, setTab] = useState<NavTab>("overview");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [claudeMailOpen, setClaudeMailOpen] = useState(false);
  const mailTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (mailTimerRef.current !== null) {
        window.clearTimeout(mailTimerRef.current);
      }
    };
  }, []);

  if (loading || !snapshot) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)] font-mono-num text-xs">
        Initializing Zero-OCR Carbon Telemetry...
      </div>
    );
  }

  const { settings, status } = snapshot;
  const powerSave = settings.power_save_motion;
  const isLight = settings.theme_mode === "light";
  const activeTheme = resolveSeed(settings.theme_seed);

  const statusStyle: Record<
    string,
    { dot: string; bg: string; fg: string; label: string }
  > = {
    ACTIVE: {
      dot: "var(--md-sys-color-success)",
      bg: "var(--md-sys-color-success-container)",
      fg: "var(--md-sys-color-success)",
      label: "ACTIVE",
    },
    REASONING: {
      dot: "var(--md-sys-color-primary)",
      bg: "var(--md-sys-color-primary-container)",
      fg: "var(--md-sys-color-on-primary-container)",
      label: "REASONING",
    },
    IDLE: {
      dot: "var(--md-sys-color-outline)",
      bg: "var(--md-sys-color-surface-container-highest)",
      fg: "var(--md-sys-color-on-surface-variant)",
      label: "IDLE",
    },
    PAUSED: {
      dot: "var(--md-sys-color-warning)",
      bg: "var(--md-sys-color-warning-container)",
      fg: "var(--md-sys-color-on-warning-container)",
      label: "PAUSED",
    },
    RATE_LIMITED: {
      dot: "var(--md-sys-color-error)",
      bg: "var(--md-sys-color-error-container)",
      fg: "var(--md-sys-color-on-error-container)",
      label: "429 LIMITED",
    },
  };
  const stBadge = statusStyle[status] ?? statusStyle.ACTIVE;

  const toggleThemeMode = () => {
    const nextMode = isLight ? "dark" : "light";
    saveSettings({ ...settings, theme_mode: nextMode });
  };

  const switchTheme = (nextTheme: ThemeSeed) => {
    saveSettings({ ...settings, theme_seed: nextTheme });
  };

  const handleAfterQuotaReset = () => {
    if (activeTheme !== "claude") return;
    if (mailTimerRef.current !== null) {
      window.clearTimeout(mailTimerRef.current);
    }
    setClaudeMailOpen(true);
    mailTimerRef.current = window.setTimeout(() => {
      setClaudeMailOpen(false);
      mailTimerRef.current = null;
    }, 7500);
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] transition-colors duration-200">
      {/* Borderless Tonal Navigation Rail */}
      <nav
        className="w-[82px] shrink-0 bg-[var(--md-sys-color-surface-container)] flex flex-col items-center py-4 justify-between select-none z-10"
        style={{ boxShadow: "4px 0 20px -8px rgba(0,0,0,0.18)" }}
      >
        <div className="flex flex-col items-center gap-5 w-full">
          {/* Brand Avatar Icon */}
          <img
            src={appIconUrl}
            alt="Human Token Tracker"
            className="w-11 h-11 rounded-[14px] object-cover shadow-md select-none"
            title="Human Token Tracker"
          />

          {/* Primary Nav Items */}
          <div className="flex flex-col items-center gap-2 w-full px-2">
            {[
              { id: "overview" as const, icon: "dashboard" as const, label: "控制台" },
              { id: "summary" as const, icon: "analytics" as const, label: "汇总" },
              { id: "reset" as const, icon: "refresh" as const, label: "重置" },
              { id: "stream" as const, icon: "terminal" as const, label: "日志流" },
            ].map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className="w-full flex flex-col items-center gap-1 py-1 cursor-pointer group"
                >
                  <div
                    className={`w-14 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${
                      active
                        ? "bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]"
                        : "text-[var(--md-sys-color-on-surface-variant)] group-hover:bg-[var(--md-sys-color-surface-container-highest)]"
                    }`}
                  >
                    <MaterialIcon name={item.icon} size={20} />
                  </div>
                  <span
                    className={`text-[10.5px] font-medium ${
                      active
                        ? "text-[var(--md-sys-color-on-surface)] font-semibold"
                        : "text-[var(--md-sys-color-on-surface-variant)]"
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Utility Actions on Rail Bottom */}
        <div className="flex flex-col items-center gap-2 w-full px-2">
          <button
            onClick={() => setShareOpen(true)}
            title="生成今日碳基算力账单"
            className="m3-btn w-11 h-11 rounded-2xl bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow-md"
          >
            <MaterialIcon name="share" size={20} />
          </button>

          <button
            onClick={() => setDebugOpen(true)}
            title="Zero-OCR 笔画透视调试器"
            className="m3-btn w-11 h-11 rounded-2xl text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-on-surface)]"
          >
            <MaterialIcon name="bug" size={20} />
          </button>

          <button
            onClick={() => setSettingsOpen(true)}
            title="参数、外观与限额设置"
            className="m3-btn w-11 h-11 rounded-2xl text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-on-surface)]"
          >
            <MaterialIcon name="tune" size={20} />
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Borderless Tonal Header Bar with One-Click Theme Switcher */}
        <header
          className="px-6 py-3.5 bg-[var(--md-sys-color-surface-container)]/85 flex items-center justify-between gap-4 shrink-0 z-[5]"
          style={{ boxShadow: "0 4px 18px -6px rgba(0,0,0,0.14)" }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-[17px] font-bold tracking-tight text-[var(--md-sys-color-on-surface)]">
                  Human Token Tracker
                </h1>
                <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                  homo-sapiens-1.0
                </span>
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono-num font-semibold px-2.5 py-0.5 rounded-full"
                  style={{ backgroundColor: stBadge.bg, color: stBadge.fg }}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      status === "ACTIVE" || status === "REASONING" ? "animate-m3-pulse" : ""
                    }`}
                    style={{ backgroundColor: stBadge.dot }}
                  />
                  {stBadge.label}
                </span>
              </div>
              <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] mt-0.5 flex items-center gap-3 flex-wrap">
                <span>BOOT {formatUptime(snapshot.boot_uptime_secs)}</span>
                <span>·</span>
                <span>FOCUS {snapshot.active_app}</span>
                <span>·</span>
                <span className="text-[var(--md-sys-color-primary)]">
                  Zero-OCR Ink Entropy ({snapshot.last_scan_ms.toFixed(1)}ms)
                </span>
              </div>
            </div>
          </div>

          {/* One-Click Theme Switcher + Quick Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="hidden sm:inline-flex p-1 rounded-full bg-[var(--md-sys-color-surface-container-high)] gap-0.5"
              title="一键切换外观主题"
            >
              {THEME_OPTIONS.map((opt) => {
                const active = activeTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => switchTheme(opt.id)}
                    className={`m3-btn px-2.5 py-1 text-[11px] ${
                      active
                        ? "bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] font-semibold"
                        : "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              onClick={toggleThemeMode}
              title={isLight ? "切换为深色模式" : "切换为浅色模式"}
              className="m3-btn m3-btn-outlined w-9 h-9 p-0"
            >
              <MaterialIcon name={isLight ? "moon" : "sun"} size={17} />
            </button>

            <button
              onClick={onToggleHud}
              className={`m3-btn px-3.5 py-1.5 text-xs ${
                settings.hud_visible ? "m3-btn-tonal" : "m3-btn-outlined"
              }`}
              title="切换桌面右下角 Mini HUD 悬浮胶囊"
            >
              <MaterialIcon name="pip" size={16} />
              <span>HUD</span>
            </button>

            <button
              onClick={onTogglePause}
              className={`m3-btn px-3.5 py-1.5 text-xs ${
                settings.paused ? "m3-btn-filled" : "m3-btn-outlined"
              }`}
            >
              <MaterialIcon name={settings.paused ? "play" : "pause"} size={16} />
              <span>{settings.paused ? "恢复" : "暂停"}</span>
            </button>

            <button
              onClick={() => setShareOpen(true)}
              className="m3-btn m3-btn-filled px-3.5 py-1.5 text-xs font-semibold"
            >
              <MaterialIcon name="share" size={15} />
              <span>账单卡片</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <RateLimitBanner
            snapshot={snapshot}
            onEditLimits={() => setSettingsOpen(true)}
          />

          {tab === "overview" && (
            <>
              {/* Row 1: 5h Limit + Week Limit + Context Window */}
              <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <QuotaCard
                  title="5h Limit"
                  subtitle="5 小时滚动碳基配额"
                  icon="schedule"
                  used={snapshot.quota_5h.used}
                  limit={snapshot.quota_5h.limit}
                  pct={snapshot.quota_5h.pct}
                  exceeded={snapshot.quota_5h.exceeded}
                  resetLabel="Rolling refill"
                  resetsInSecs={snapshot.quota_5h.resets_in_secs}
                  accentRole="primary"
                  powerSave={powerSave}
                  onEdit={() => setSettingsOpen(true)}
                  delayMs={0}
                />

                <QuotaCard
                  title="Week Limit"
                  subtitle={
                    settings.week_mode === "calendar"
                      ? "自然周限额（周一 00:00 重置）"
                      : "过去 7 天滚动周限额"
                  }
                  icon="calendar"
                  used={snapshot.quota_week.used}
                  limit={snapshot.quota_week.limit}
                  pct={snapshot.quota_week.pct}
                  exceeded={snapshot.quota_week.exceeded}
                  resetLabel={settings.week_mode === "calendar" ? "Resets in" : "Oldest ages"}
                  resetsInSecs={snapshot.quota_week.resets_in_secs}
                  sparkline={snapshot.week_daily}
                  accentRole="secondary"
                  powerSave={powerSave}
                  onEdit={() => setSettingsOpen(true)}
                  delayMs={45}
                />

                <QuotaCard
                  title="Context Window"
                  subtitle="今日大脑上下文装载率"
                  icon="memory"
                  used={snapshot.context_used}
                  limit={snapshot.context_limit}
                  pct={snapshot.context_pct}
                  exceeded={snapshot.context_pct >= 100}
                  resetLabel={
                    snapshot.context_pct >= 80
                      ? "Recommend coffee compaction"
                      : "Attention nominal"
                  }
                  accentRole="tertiary"
                  powerSave={powerSave}
                  onEdit={() => setSettingsOpen(true)}
                  delayMs={90}
                />
              </section>

              {/* Row 2: Core 4 KPIs */}
              <KpiGrid
                snapshot={snapshot}
                onChangePricing={(modelId) =>
                  saveSettings({ ...settings, pricing_model: modelId })
                }
              />

              {/* Row 3: Extras Pills */}
              <ExtrasStrip snapshot={snapshot} />

              {/* Row 4: 24h Chart + Top Apps */}
              <section className="grid grid-cols-1 lg:grid-cols-5 gap-3.5">
                <div className="lg:col-span-3">
                  <HourlyChart hourly={snapshot.hourly} />
                </div>
                <div className="lg:col-span-2">
                  <TopAppsCard apps={snapshot.top_apps} />
                </div>
              </section>

              {/* Row 5: Compact Live Telemetry Stream */}
              <TelemetryLog logs={snapshot.logs} compact />

              {/* Deadpan Footer Diagnosis (Borderless + Soft Shadow) */}
              <footer
                className="px-4 py-2.5 rounded-[var(--card-radius)] bg-[var(--md-sys-color-surface-container-low)] flex items-center justify-between gap-3 text-xs"
                style={{ boxShadow: "var(--card-shadow)" }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MaterialIcon
                    name="shield"
                    size={16}
                    className="text-[var(--md-sys-color-primary)]"
                  />
                  <span className="text-[var(--md-sys-color-on-surface)] truncate">
                    {getCarbonDiagnosis(snapshot)}
                  </span>
                </div>
                <span className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                  In-Memory Only · Zero Text Stored
                </span>
              </footer>
            </>
          )}

          {tab === "summary" && (
            <SummaryPage
              pricingModel={settings.pricing_model}
              customModels={settings.custom_pricing_models}
              refreshTrigger={snapshot.today.input_tokens + snapshot.today.output_tokens}
            />
          )}

          {tab === "reset" && (
            <ResetQuotaPage
              snapshot={snapshot}
              onResetQuotas={onResetQuotas}
              onAfterReset={handleAfterQuotaReset}
            />
          )}

          {tab === "stream" && <TelemetryLog logs={snapshot.logs} />}
        </main>
      </div>

      {/* Claude Theme Reset Easter Egg: Bottom-Right Incoming Email Toast */}
      {claudeMailOpen && (
        <div
          className="fixed bottom-5 right-5 z-50 w-[356px] rounded-2xl bg-[var(--md-sys-color-surface-container)] p-4 animate-mail-pop"
          style={{ boxShadow: "0 18px 44px -8px rgba(0, 0, 0, 0.48), 0 4px 16px -2px rgba(218, 119, 87, 0.25)" }}
          role="alert"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] flex items-center justify-center shrink-0">
              <MaterialIcon name="mail" size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--md-sys-color-primary)] truncate">
                  Anthropic Trust & Safety
                </span>
                <span className="text-[10px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                  Just now
                </span>
              </div>
              <div className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)] truncate">
                noreply@mail.anthropic.com
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[var(--md-sys-color-error)] leading-snug">
                your account has been suspended...
              </p>
            </div>
            <button
              onClick={() => setClaudeMailOpen(false)}
              className="m3-btn w-7 h-7 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)] shrink-0"
              aria-label="关闭通知"
            >
              <MaterialIcon name="close" size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Modals & Side Sheet */}
      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={saveSettings}
        onResetToday={onResetToday}
      />

      <ShareReceiptModal
        open={shareOpen}
        snapshot={snapshot}
        onClose={() => setShareOpen(false)}
      />

      <DebugInspectorModal
        open={debugOpen}
        onClose={() => setDebugOpen(false)}
      />
    </div>
  );
};

export default App;
