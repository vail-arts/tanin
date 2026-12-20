/**
 * Timestamp helpers. All stored boundaries are UTC instants (ISO strings with Z or an explicit offset).
 * The student's IANA time zone is used only to parse wall-clock input and to display times.
 * Intervals are half-open: [start, end).
 */

export interface TimeWindow {
  readonly start: string;
  readonly end: string;
}

export interface LocalDate {
  readonly year: number;
  readonly month: number; // 1-12
  readonly day: number;
}

export interface LocalDateTime extends LocalDate {
  readonly hour: number;
  readonly minute: number;
}

export interface ZonedParts extends LocalDateTime {
  readonly second: number;
  /** 0 = Sunday ... 6 = Saturday */
  readonly weekday: number;
}

const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** True for an ISO-8601 instant with seconds optional and a mandatory Z or ±HH:MM offset. */
export function isIsoInstant(value: string): boolean {
  const m = ISO_INSTANT.exec(value);
  if (!m) return false;
  const [, y, mo, d, h, mi, s] = m;
  const year = Number(y), month = Number(mo), day = Number(d);
  if (month < 1 || month > 12 || Number(h) > 23 || Number(mi) > 59 || Number(s ?? 0) > 59) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return false;
  return Number.isFinite(Date.parse(value));
}

export const toMs = (iso: string): number => Date.parse(iso);
export const toIso = (ms: number): string => new Date(ms).toISOString();
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

export function windowMinutes(w: TimeWindow): number {
  return Math.round((toMs(w.end) - toMs(w.start)) / MINUTE_MS);
}

/** Half-open overlap: adjacent windows ([9,10) and [10,11)) do not overlap. */
export function intervalsOverlap(a: TimeWindow, b: TimeWindow): boolean {
  return toMs(a.start) < toMs(b.end) && toMs(b.start) < toMs(a.end);
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Wall-clock parts of an instant in a given IANA time zone. */
export function getZonedParts(ms: number, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const p of partsFormatter(timeZone).formatToParts(new Date(ms))) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS.indexOf(out.weekday ?? "Sun"),
  };
}

/** Offset of the zone from UTC at a given instant, in milliseconds (positive east of Greenwich). */
function zoneOffsetMs(ms: number, timeZone: string): number {
  const p = getZonedParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * Convert a wall-clock time in a zone to a UTC ISO instant.
 * A wall time inside a DST gap (which does not exist) is moved forward by the gap length,
 * so a parsed interval can never become negative.
 */
export function zonedTimeToUtc(local: LocalDateTime, timeZone: string): string {
  const wallAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  const firstGuess = wallAsUtc - zoneOffsetMs(wallAsUtc, timeZone);
  const secondOffset = zoneOffsetMs(firstGuess, timeZone);
  const candidate = wallAsUtc - secondOffset;
  const check = getZonedParts(candidate, timeZone);
  if (check.hour === local.hour && check.minute === local.minute) return toIso(candidate);
  // DST gap: the requested wall time does not exist; use the offset from before the transition.
  return toIso(wallAsUtc - zoneOffsetMs(wallAsUtc - 6 * HOUR_MS, timeZone));
}

export function addLocalDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Same local calendar day in the given zone. */
export function isSameLocalDay(aMs: number, bMs: number, timeZone: string): boolean {
  const a = getZonedParts(aMs, timeZone);
  const b = getZonedParts(bMs, timeZone);
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Locale display helpers (en-IN by default; the app UI is English). */
export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function formatDate(iso: string, timeZone: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone, weekday: "short", day: "numeric", month: "short", ...opts }).format(
    new Date(iso),
  );
}

export function formatDateTime(iso: string, timeZone: string): string {
  return `${formatDate(iso, timeZone)}, ${formatTime(iso, timeZone)}`;
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Start of the local calendar day containing `ms`, plus `offsetDays`, as epoch ms. */
export function localDayStartMs(ms: number, timeZone: string, offsetDays = 0): number {
  const p = getZonedParts(ms, timeZone);
  const d = addLocalDays(p, offsetDays);
  return toMs(zonedTimeToUtc({ ...d, hour: 0, minute: 0 }, timeZone));
}
