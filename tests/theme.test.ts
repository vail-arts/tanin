import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME_PREFERENCE,
  msUntilNextThemeBoundary,
  resolveTheme,
  themeBootScript,
  type ThemePreference,
} from "@/core/theme";

// 2026-12-19 in Asia/Kolkata (UTC+05:30)
const kolkata = (hhmm: string) => Date.parse(`2026-12-19T${hhmm}:00+05:30`);
const auto: ThemePreference = { ...DEFAULT_THEME_PREFERENCE, mode: "auto", timeZone: "Asia/Kolkata" };

describe("resolveTheme (auto schedule, default 06:00 light / 22:00 dark)", () => {
  it.each([
    ["05:59", "dark"],
    ["06:00", "light"],
    ["21:59", "light"],
    ["22:00", "dark"],
    ["00:30", "dark"],
  ] as const)("at %s local it is %s", (time, expected) => {
    expect(resolveTheme(auto, kolkata(time), false)).toBe(expected);
  });

  it("evaluates the schedule in the configured time zone, not UTC", () => {
    // 23:00 in Kolkata is 17:30 UTC; schedule is local, so dark.
    expect(resolveTheme(auto, Date.parse("2026-12-19T17:30:00Z"), false)).toBe("dark");
  });

  it("supports a custom schedule", () => {
    const custom = { ...auto, dayStart: "07:30", nightStart: "20:00" };
    expect(resolveTheme(custom, kolkata("07:00"), false)).toBe("dark");
    expect(resolveTheme(custom, kolkata("19:59"), false)).toBe("light");
    expect(resolveTheme(custom, kolkata("20:00"), false)).toBe("dark");
  });
});

describe("resolveTheme (manual and system)", () => {
  it("never overrides a manual choice", () => {
    expect(resolveTheme({ ...auto, mode: "light" }, kolkata("23:00"), true)).toBe("light");
    expect(resolveTheme({ ...auto, mode: "dark" }, kolkata("12:00"), false)).toBe("dark");
  });

  it("follows the operating system in system mode", () => {
    expect(resolveTheme({ ...auto, mode: "system" }, kolkata("12:00"), true)).toBe("dark");
    expect(resolveTheme({ ...auto, mode: "system" }, kolkata("23:00"), false)).toBe("light");
  });
});

describe("msUntilNextThemeBoundary", () => {
  it("counts down to the next switch in auto mode", () => {
    expect(msUntilNextThemeBoundary(auto, kolkata("21:00"))).toBe(60 * 60 * 1000);
    expect(msUntilNextThemeBoundary(auto, kolkata("23:00"))).toBe(7 * 60 * 60 * 1000);
  });

  it("returns null outside auto mode", () => {
    expect(msUntilNextThemeBoundary({ ...auto, mode: "dark" }, kolkata("21:00"))).toBeNull();
  });
});

describe("themeBootScript", () => {
  function runBoot(stored: string | null, nowMs: number, systemDark: boolean) {
    const attrs: Record<string, string> = {};
    const fakeWindow = {
      localStorage: { getItem: () => stored },
      matchMedia: () => ({ matches: systemDark }),
      document: { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v), style: {} as Record<string, string> } },
      Date: { now: () => nowMs },
    };
    // The boot script is a self-contained string; run it against fake globals.
    new Function("window", "localStorage", "matchMedia", "document", "Date", themeBootScript("tanin:theme:v1"))(
      fakeWindow,
      fakeWindow.localStorage,
      fakeWindow.matchMedia,
      fakeWindow.document,
      fakeWindow.Date,
    );
    return attrs["data-theme"];
  }

  it("applies the stored preference before first paint using the same rules", () => {
    const stored = JSON.stringify({ ...auto });
    expect(runBoot(stored, kolkata("23:00"), false)).toBe("dark");
    expect(runBoot(stored, kolkata("10:00"), true)).toBe("light");
    expect(runBoot(JSON.stringify({ ...auto, mode: "dark" }), kolkata("10:00"), false)).toBe("dark");
  });

  it("falls back to the default auto schedule without throwing when storage is corrupt", () => {
    // 12:00 UTC is daytime in both UTC and Asia/Kolkata, so the result does not depend on the test machine's zone.
    expect(runBoot("{not json", Date.parse("2026-12-19T12:00:00Z"), false)).toBe("light");
  });
});
