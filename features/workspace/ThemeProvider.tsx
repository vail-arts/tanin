"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_THEME_PREFERENCE,
  msUntilNextThemeBoundary,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from "@/core/theme";
import { pixelThemeSwap } from "./themeWipe";

interface ThemeContextValue {
  readonly preference: ThemePreference;
  readonly resolved: ResolvedTheme;
  setPreference(next: ThemePreference): void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStored(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME_PREFERENCE;
    const p = JSON.parse(raw) as Partial<ThemePreference>;
    const mode = p.mode && ["auto", "light", "dark", "system"].includes(p.mode) ? p.mode : "auto";
    const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
    return {
      mode,
      dayStart: p.dayStart && clock.test(p.dayStart) ? p.dayStart : DEFAULT_THEME_PREFERENCE.dayStart,
      nightStart: p.nightStart && clock.test(p.nightStart) ? p.nightStart : DEFAULT_THEME_PREFERENCE.nightStart,
      ...(typeof p.timeZone === "string" ? { timeZone: p.timeZone } : {}),
    };
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  const [resolved, setResolved] = useState<ResolvedTheme>("light");

  const shown = useRef<ResolvedTheme | null>(null);

  const apply = useCallback((pref: ThemePreference) => {
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const next = resolveTheme(pref, Date.now(), systemDark);
    const swap = () => {
      document.documentElement.setAttribute("data-theme", next);
      document.documentElement.style.colorScheme = next;
      setResolved(next);
    };
    // First paint already has the right theme from the boot script; later light/dark changes get the pixel wipe.
    const before = shown.current ?? document.documentElement.getAttribute("data-theme");
    shown.current = next;
    if (before && before !== next && document.visibilityState === "visible") pixelThemeSwap(next, swap);
    else swap();
  }, []);

  useEffect(() => {
    const stored = readStored();
    setPreferenceState(stored);
    apply(stored);
  }, [apply]);

  // Re-evaluate at the next scheduled switch, when the tab returns, and when the OS theme changes.
  useEffect(() => {
    const wait = msUntilNextThemeBoundary(preference, Date.now());
    const timer = wait === null ? undefined : window.setTimeout(() => apply(preference), wait + 500);
    const onVisible = () => document.visibilityState === "visible" && apply(preference);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onMedia = () => apply(preference);
    document.addEventListener("visibilitychange", onVisible);
    media.addEventListener("change", onMedia);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      media.removeEventListener("change", onMedia);
    };
  }, [preference, apply]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable: the choice still applies for this visit.
      }
      setPreferenceState(next);
      apply(next);
    },
    [apply],
  );

  const value = useMemo(() => ({ preference, resolved, setPreference }), [preference, resolved, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
