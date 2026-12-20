import { describe, expect, it } from "vitest";
import { THEME_WIPE_TOTAL_MS, wipeCellSize, wipeDelays } from "@/core/themeWipe";

describe("theme pixel wipe", () => {
  it("finishes fast: every cell has started within the spread", () => {
    const d = wipeDelays(30, 19);
    expect(d).toHaveLength(30 * 19);
    expect(Math.min(...d)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...d)).toBeLessThan(THEME_WIPE_TOTAL_MS);
    expect(THEME_WIPE_TOTAL_MS).toBeLessThanOrEqual(450);
  });

  it("runs as a diagonal from the top-left to the bottom-right", () => {
    const d = wipeDelays(20, 10);
    const first = d.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const last = d.slice(-5).reduce((a, b) => a + b, 0) / 5;
    expect(first).toBeLessThan(last);
  });

  it("is deterministic", () => {
    expect(wipeDelays(8, 6)).toEqual(wipeDelays(8, 6));
  });

  it("keeps the cell count bounded on ultrawide screens", () => {
    const size = wipeCellSize(2560);
    expect(Math.ceil(2560 / size) * Math.ceil(1440 / size)).toBeLessThanOrEqual(1200);
    expect(wipeCellSize(360)).toBeGreaterThanOrEqual(32);
  });
});
