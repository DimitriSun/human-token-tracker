import { useCallback, useEffect, useRef, useState } from "react";
import type { AppSettings, DashboardSnapshot } from "../types/telemetry";
import {
  getSnapshot,
  resetQuotas,
  resetToday,
  subscribeTelemetry,
  toggleHud,
  togglePause,
  updateSettings,
} from "../lib/tauri";

export function useTelemetry() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  // Track last saved theme values so periodic 1s telemetry ticks never stomp on live theme previews!
  const lastThemeKeyRef = useRef<string>("");

  const normalizeTheme = (seed?: string) => {
    if (seed === "codex" || seed === "emerald") return "codex";
    if (seed === "claude" || seed === "amber") return "claude";
    if (seed === "antigravity" || seed === "blue") return "antigravity";
    return "default";
  };

  const applyThemeAttributes = useCallback((settings: AppSettings, force = false) => {
    const mode = settings.theme_mode === "light" ? "light" : "dark";
    const seed = normalizeTheme(settings.theme_seed);
    const power = settings.power_save_motion ? "true" : "false";
    const key = `${mode}|${seed}|${power}`;

    if (!force && lastThemeKeyRef.current === key) {
      return;
    }
    lastThemeKeyRef.current = key;

    const root = document.documentElement;
    root.setAttribute("data-theme", mode);
    root.setAttribute("data-seed", seed);
    root.setAttribute("data-power-save", power);
    root.classList.toggle("dark", mode === "dark");
  }, []);

  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | null = null;

    getSnapshot()
      .then((snap) => {
        if (!mounted) return;
        setSnapshot(snap);
        applyThemeAttributes(snap.settings, true);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    subscribeTelemetry((snap) => {
      if (!mounted) return;
      setSnapshot(snap);
      applyThemeAttributes(snap.settings, false);
    }).then((fn) => {
      if (mounted) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      mounted = false;
      if (unlisten) unlisten();
    };
  }, [applyThemeAttributes]);

  const saveSettings = useCallback(
    async (next: AppSettings) => {
      applyThemeAttributes(next, true);
      const updated = await updateSettings(next);
      setSnapshot(updated);
      applyThemeAttributes(updated.settings, true);
      return updated;
    },
    [applyThemeAttributes]
  );

  const onTogglePause = useCallback(async () => {
    const updated = await togglePause();
    setSnapshot(updated);
  }, []);

  const onToggleHud = useCallback(async () => {
    const updated = await toggleHud();
    setSnapshot(updated);
  }, []);

  const onResetToday = useCallback(async () => {
    const updated = await resetToday();
    setSnapshot(updated);
  }, []);

  const onResetQuotas = useCallback(async (reset5h: boolean, resetWeek: boolean) => {
    const updated = await resetQuotas(reset5h, resetWeek);
    setSnapshot(updated);
    return updated;
  }, []);

  return {
    snapshot,
    loading,
    saveSettings,
    onTogglePause,
    onToggleHud,
    onResetToday,
    onResetQuotas,
  };
}
