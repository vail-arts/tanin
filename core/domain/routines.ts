/**
 * Weekly routines expanded on demand. Planning, the planner and the calendar all read time through
 * availabilityFor / commitmentsFor, so one-off windows and repeating routines are treated the same way.
 */
import { addLocalDays, getZonedParts, zonedTimeToUtc } from "./time";
import type { Commitment, Routine, WorkspaceSnapshot } from "./types";

const DAY_MS = 24 * 3600_000;

export interface RoutineOccurrence {
  readonly routineId: string;
  /** Local date, YYYY-MM-DD. */
  readonly date: string;
  readonly start: string;
  readonly end: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Every occurrence of a routine that overlaps [fromMs, toMs), in the routine owner's time zone. */
export function expandRoutine(r: Routine, fromMs: number, toMs: number, timeZone: string): RoutineOccurrence[] {
  if (toMs <= fromMs) return [];
  const first = getZonedParts(fromMs - DAY_MS, timeZone);
  const days = Math.ceil((toMs - fromMs) / DAY_MS) + 2;
  const [sh, sm] = r.start.split(":").map(Number) as [number, number];
  const [eh, em] = r.end.split(":").map(Number) as [number, number];
  const out: RoutineOccurrence[] = [];
  for (let i = 0; i < days; i++) {
    const d = addLocalDays(first, i);
    const date = `${d.year}-${pad(d.month)}-${pad(d.day)}`;
    if ((r.from && date < r.from) || (r.until && date > r.until)) continue;
    const weekday = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
    if (!r.weekdays.includes(weekday)) continue;
    const start = zonedTimeToUtc({ ...d, hour: sh, minute: sm }, timeZone);
    const end = zonedTimeToUtc({ ...d, hour: eh, minute: em }, timeZone);
    if (Date.parse(end) <= fromMs || Date.parse(start) >= toMs || Date.parse(end) <= Date.parse(start)) continue;
    out.push({ routineId: r.id, date, start, end });
  }
  return out;
}

export interface FreeWindow {
  readonly id: string;
  readonly memberId: string;
  readonly start: string;
  readonly end: string;
  /** Set when the window comes from a weekly routine. */
  readonly routineId?: string;
}

const overlapsRange = (w: { start: string; end: string }, fromMs: number, toMs: number) => Date.parse(w.end) > fromMs && Date.parse(w.start) < toMs;
const byStart = (a: { start: string }, b: { start: string }) => Date.parse(a.start) - Date.parse(b.start);

/** One-off free windows plus weekly free routines for a member, overlapping [fromMs, toMs), sorted by start. */
export function availabilityFor(ws: WorkspaceSnapshot, memberId: string, fromMs: number, toMs: number): FreeWindow[] {
  const oneOff: FreeWindow[] = ws.availability.filter((w) => w.memberId === memberId && overlapsRange(w, fromMs, toMs));
  const weekly = ws.routines
    .filter((r) => r.ownerId === memberId && r.type === "free")
    .flatMap((r) => expandRoutine(r, fromMs, toMs, ws.profiles.find(p => p.id === r.ownerId)?.timezone ?? ws.timeZone).map((o) => ({ id: `${r.id}@${o.date}`, memberId, start: o.start, end: o.end, routineId: r.id })));
  return [...oneOff, ...weekly].sort(byStart);
}

export type BusyBlock = Commitment & { readonly routineId?: string };

/** One-off commitments plus weekly busy routines for an owner, overlapping [fromMs, toMs), sorted by start. */
export function commitmentsFor(ws: WorkspaceSnapshot, ownerId: string, fromMs: number, toMs: number): BusyBlock[] {
  const oneOff: BusyBlock[] = ws.commitments.filter((c) => c.ownerId === ownerId && overlapsRange(c, fromMs, toMs));
  const weekly = ws.routines
    .filter((r) => r.ownerId === ownerId && r.type === "busy")
    .flatMap((r) =>
      expandRoutine(r, fromMs, toMs, ws.profiles.find(p => p.id === r.ownerId)?.timezone ?? ws.timeZone).map((o) => ({
        id: `${r.id}@${o.date}`,
        ownerId,
        kind: r.kind ?? "personal",
        label: r.label?.trim() || "Busy",
        start: o.start,
        end: o.end,
        blocking: true,
        routineId: r.id,
      })),
    );
  return [...oneOff, ...weekly].sort(byStart);
}
