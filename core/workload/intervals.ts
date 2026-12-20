/** Half-open interval maths on epoch milliseconds: [s, e). Pure and allocation-light. */
export interface Iv {
  readonly s: number;
  readonly e: number;
}

export const MINUTE_MS = 60_000;

export function mergeIntervals(list: readonly Iv[]): Iv[] {
  const sorted = list.filter((i) => i.e > i.s).sort((a, b) => a.s - b.s || a.e - b.e);
  const out: Iv[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur.s <= last.e) out[out.length - 1] = { s: last.s, e: Math.max(last.e, cur.e) };
    else out.push({ s: cur.s, e: cur.e });
  }
  return out;
}

/** a minus the union of b. Both inputs may be unsorted; overlaps in b are counted once. */
export function subtractIntervals(a: readonly Iv[], b: readonly Iv[]): Iv[] {
  const base = mergeIntervals(a);
  const cut = mergeIntervals(b);
  const out: Iv[] = [];
  for (const w of base) {
    let start = w.s;
    for (const c of cut) {
      if (c.e <= start || c.s >= w.e) continue;
      if (c.s > start) out.push({ s: start, e: c.s });
      start = Math.max(start, c.e);
      if (start >= w.e) break;
    }
    if (start < w.e) out.push({ s: start, e: w.e });
  }
  return out;
}

export function clip(list: readonly Iv[], range: Iv): Iv[] {
  return mergeIntervals(list.map((i) => ({ s: Math.max(i.s, range.s), e: Math.min(i.e, range.e) })));
}

export function totalMinutes(list: readonly Iv[]): number {
  return Math.round(list.reduce((sum, i) => sum + (i.e - i.s), 0) / MINUTE_MS);
}

/** Free minutes inside [from, to). */
export function minutesBetween(list: readonly Iv[], from: number, to: number): number {
  return to <= from ? 0 : totalMinutes(clip(list, { s: from, e: to }));
}

export const ceilToMinute = (ms: number) => Math.ceil(ms / MINUTE_MS) * MINUTE_MS;

/** Earliest contiguous slot of `minutes` starting at or after `ready` (minute aligned) and ending by `deadline`. */
export function earliestSlot(free: readonly Iv[], ready: number, deadline: number, minutes: number): Iv | null {
  const from = ceilToMinute(ready);
  const length = minutes * MINUTE_MS;
  for (const w of free) {
    const s = Math.max(ceilToMinute(w.s), from);
    const e = s + length;
    if (e <= w.e && e <= deadline) return { s, e };
    if (s >= deadline) return null;
  }
  return null;
}

export function contains(windows: readonly Iv[], iv: Iv): boolean {
  return windows.some((w) => w.s <= iv.s && iv.e <= w.e);
}

export const overlaps = (a: Iv, b: Iv) => a.s < b.e && b.s < a.e;
