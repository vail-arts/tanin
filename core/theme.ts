/**
 * Theme resolution. Default is "auto": light from 06:00 to 22:00 and dark otherwise, in the student's
 * time zone (custom schedule allowed). Manual light/dark always wins; "system" follows the OS.
 *
 * resolveThemeCore is deliberately self-contained (no outside references, no Date constructor) so the
 * exact same function can be serialised into the inline boot script that runs before first paint.
 */

export type ThemeMode = "auto" | "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export interface ThemePreference {
  readonly mode: ThemeMode;
  /** "HH:MM" local time when light begins (auto mode). */
  readonly dayStart: string;
  /** "HH:MM" local time when dark begins (auto mode). */
  readonly nightStart: string;
  /** IANA zone for the schedule; device zone when absent. */
  readonly timeZone?: string;
}

export const THEME_STORAGE_KEY = "tanin:theme:v1";
export const DEFAULT_THEME_PREFERENCE: ThemePreference = { mode: "auto", dayStart: "06:00", nightStart: "22:00" };

/* eslint-disable no-var -- ES5-style on purpose: this function body is inlined into the boot script. */
function resolveThemeCore(pref: Partial<ThemePreference> | null, nowMs: number, systemDark: boolean): ResolvedTheme {
  var mode = pref ? pref.mode : "auto";
  if (mode === "light" || mode === "dark") return mode;
  if (mode === "system") return systemDark ? "dark" : "light";
  function toMinutes(value: string | undefined, fallback: number): number {
    var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
  }
  function localMinutes(timeZone: string | undefined): number {
    var opts: Intl.DateTimeFormatOptions = { hourCycle: "h23", hour: "numeric", minute: "numeric" };
    if (timeZone) opts.timeZone = timeZone;
    var parts = new Intl.DateTimeFormat("en-US", opts).formatToParts(nowMs);
    var h = 0;
    var mi = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i]!;
      if (p.type === "hour") h = Number(p.value) % 24;
      if (p.type === "minute") mi = Number(p.value);
    }
    return h * 60 + mi;
  }
  var day = toMinutes(pref ? pref.dayStart : undefined, 360);
  var night = toMinutes(pref ? pref.nightStart : undefined, 1320);
  var local: number;
  try {
    local = localMinutes(pref ? pref.timeZone : undefined);
  } catch (e) {
    local = localMinutes(undefined); // unknown zone: fall back to the device zone
  }
  if (day === night) return "light";
  var isDay = day < night ? local >= day && local < night : local >= day || local < night;
  return isDay ? "light" : "dark";
}
/* eslint-enable no-var */

export function resolveTheme(pref: ThemePreference, nowMs: number, systemPrefersDark: boolean): ResolvedTheme {
  return resolveThemeCore(pref, nowMs, systemPrefersDark);
}

/** Milliseconds until the auto schedule next switches (null outside auto mode). Re-evaluate on resume too. */
export function msUntilNextThemeBoundary(pref: ThemePreference, nowMs: number): number | null {
  if (pref.mode !== "auto") return null;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: pref.timeZone,
    hourCycle: "h23",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(nowMs);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const local = (get("hour") % 24) * 60 + get("minute");
  const until = (target: number) => ((target - local + 1440) % 1440 || 1440);
  const minutes = Math.min(until(toMin(pref.dayStart)), until(toMin(pref.nightStart)));
  return minutes * 60_000 - get("second") * 1000 - (nowMs % 1000);
}

/** Inline script for <head>: applies data-theme before first paint to avoid a theme flash. */
export function themeBootScript(storageKey: string = THEME_STORAGE_KEY): string {
  return `(function(){var root=document.documentElement;try{var raw=null;try{raw=localStorage.getItem(${JSON.stringify(
    storageKey,
  )})}catch(e){}var pref=null;try{pref=raw?JSON.parse(raw):null}catch(e){pref=null}var sys=false;try{sys=matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}var t=(${resolveThemeCore.toString()})(pref||${JSON.stringify(
    DEFAULT_THEME_PREFERENCE,
  )},Date.now(),sys);root.setAttribute("data-theme",t);root.style.colorScheme=t}catch(e){root.setAttribute("data-theme","light")}})();`;
}
