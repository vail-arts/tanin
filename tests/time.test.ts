import { describe, expect, it } from "vitest";
import {
  addLocalDays,
  getZonedParts,
  intervalsOverlap,
  isIsoInstant,
  windowMinutes,
  zonedTimeToUtc,
} from "@/core/domain/time";

describe("zonedTimeToUtc", () => {
  it("converts Asia/Kolkata wall time (UTC+05:30, no DST) to a UTC instant", () => {
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 19, hour: 9, minute: 0 }, "Asia/Kolkata")).toBe(
      "2026-12-19T03:30:00.000Z",
    );
  });

  it("uses the summer offset for America/New_York in July", () => {
    expect(zonedTimeToUtc({ year: 2026, month: 7, day: 1, hour: 9, minute: 0 }, "America/New_York")).toBe(
      "2026-07-01T13:00:00.000Z",
    );
  });

  it("uses the winter offset for America/New_York in January", () => {
    expect(zonedTimeToUtc({ year: 2026, month: 1, day: 15, hour: 9, minute: 0 }, "America/New_York")).toBe(
      "2026-01-15T14:00:00.000Z",
    );
  });

  it("moves a wall time that does not exist (DST gap) forward instead of producing a negative interval", () => {
    // 2026-03-08 02:30 does not exist in New York; clocks jump 02:00 -> 03:00.
    const iso = zonedTimeToUtc({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, "America/New_York");
    const parts = getZonedParts(Date.parse(iso), "America/New_York");
    expect(parts.hour).toBe(3);
    expect(parts.minute).toBe(30);
  });
});

describe("getZonedParts", () => {
  it("round-trips with zonedTimeToUtc", () => {
    const iso = zonedTimeToUtc({ year: 2026, month: 12, day: 31, hour: 23, minute: 45 }, "Asia/Kolkata");
    expect(getZonedParts(Date.parse(iso), "Asia/Kolkata")).toMatchObject({
      year: 2026,
      month: 12,
      day: 31,
      hour: 23,
      minute: 45,
    });
  });
});

describe("addLocalDays", () => {
  it("rolls over month and year boundaries", () => {
    expect(addLocalDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(addLocalDays({ year: 2027, month: 3, day: 1 }, -1)).toEqual({ year: 2027, month: 2, day: 28 });
  });
});

describe("intervals (half-open [start, end))", () => {
  const w = (start: string, end: string) => ({ start, end });

  it("treats adjacent intervals as non-overlapping", () => {
    expect(intervalsOverlap(w("2026-12-19T09:00:00Z", "2026-12-19T10:00:00Z"), w("2026-12-19T10:00:00Z", "2026-12-19T11:00:00Z"))).toBe(false);
  });

  it("detects a real overlap", () => {
    expect(intervalsOverlap(w("2026-12-19T09:00:00Z", "2026-12-19T10:30:00Z"), w("2026-12-19T10:00:00Z", "2026-12-19T11:00:00Z"))).toBe(true);
  });

  it("measures window length in whole minutes", () => {
    expect(windowMinutes(w("2026-12-19T09:00:00Z", "2026-12-19T10:30:00Z"))).toBe(90);
  });
});

describe("isIsoInstant", () => {
  it("accepts UTC Z and explicit offsets", () => {
    expect(isIsoInstant("2026-12-19T03:30:00Z")).toBe(true);
    expect(isIsoInstant("2026-12-19T09:00:00+05:30")).toBe(true);
  });

  it("rejects local times without an offset and impossible dates", () => {
    expect(isIsoInstant("2026-12-19T09:00:00")).toBe(false);
    expect(isIsoInstant("2026-02-30T09:00:00Z")).toBe(false);
  });
});

describe("localDayStartMs", () => {
  it("returns local midnight in the zone, offset by whole days", async () => {
    const { localDayStartMs } = await import("@/core/domain/time");
    const at = Date.parse("2026-12-19T20:00:00.000Z"); // 01:30 on 20 Dec in Kolkata
    expect(new Date(localDayStartMs(at, "Asia/Kolkata")).toISOString()).toBe("2026-12-19T18:30:00.000Z");
    expect(new Date(localDayStartMs(at, "Asia/Kolkata", 1)).toISOString()).toBe("2026-12-20T18:30:00.000Z");
    expect(new Date(localDayStartMs(at, "UTC", -1)).toISOString()).toBe("2026-12-18T00:00:00.000Z");
  });
});
