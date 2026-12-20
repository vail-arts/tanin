import { describe, expect, it } from "vitest";
import { clip, earliestSlot, mergeIntervals, subtractIntervals, totalMinutes } from "@/core/workload/intervals";

const H = 3_600_000;
describe("interval maths (half-open, ms)", () => {
  it("merges overlapping and adjacent intervals", () => {
    expect(mergeIntervals([{ s: 3 * H, e: 4 * H }, { s: 1 * H, e: 2 * H }, { s: 2 * H, e: 3 * H }, { s: 3.5 * H, e: 5 * H }])).toEqual([{ s: 1 * H, e: 5 * H }]);
  });

  it("subtracts the union of blocks, counting overlaps once (W04)", () => {
    const free = subtractIntervals([{ s: 0, e: 10 * H }], [{ s: 2 * H, e: 4 * H }, { s: 3 * H, e: 5 * H }, { s: 8 * H, e: 9 * H }]);
    expect(free).toEqual([{ s: 0, e: 2 * H }, { s: 5 * H, e: 8 * H }, { s: 9 * H, e: 10 * H }]);
    expect(totalMinutes(free)).toBe(6 * 60);
  });

  it("clips to a horizon", () => {
    expect(clip([{ s: 0, e: 5 * H }, { s: 6 * H, e: 8 * H }], { s: 4 * H, e: 7 * H })).toEqual([{ s: 4 * H, e: 5 * H }, { s: 6 * H, e: 7 * H }]);
  });

  it("finds the earliest contiguous slot after ready and ending by the deadline, minute aligned", () => {
    const free = [{ s: 0, e: 1 * H }, { s: 2 * H, e: 5 * H }];
    expect(earliestSlot(free, 0, 10 * H, 90)).toEqual({ s: 2 * H, e: 3.5 * H });
    expect(earliestSlot(free, 2.5 * H + 1, 10 * H, 60)).toEqual({ s: 2.5 * H + 60_000, e: 3.5 * H + 60_000 });
    expect(earliestSlot(free, 0, 3 * H, 90)).toBeNull();
  });

  it("allows a slot that ends exactly at the deadline (W18)", () => {
    expect(earliestSlot([{ s: 0, e: 2 * H }], 0, 2 * H, 120)).toEqual({ s: 0, e: 2 * H });
  });
});
