/**
 * Timer and stopwatch maths from stored timestamps (BOPS_SPEC "Timer/notification behavior").
 * Elapsed time is always recomputed from runningSince + elapsedBeforePauseMs, so reloads and sleeping tabs stay correct.
 */
import type { Timer } from "@/core/domain/types";

const iso = (ms: number) => new Date(ms).toISOString();
export const MAX_TIMER_MINUTES = 24 * 60;

export function elapsedMs(t: Timer, now: number): number {
  const running = t.state === "running" && t.runningSince ? Math.max(0, now - Date.parse(t.runningSince)) : 0;
  const total = t.elapsedBeforePauseMs + running;
  return t.kind === "timer" && t.targetDurationMs !== undefined ? Math.min(total, t.targetDurationMs) : total;
}

export function remainingMs(t: Timer, now: number): number | null {
  if (t.kind !== "timer" || t.targetDurationMs === undefined) return null;
  return Math.max(0, t.targetDurationMs - elapsedMs(t, now));
}

export function startTimer(o: { id: string; ownerId: string; minutes: number; now: number; label?: string }): Timer {
  if (!Number.isInteger(o.minutes) || o.minutes <= 0 || o.minutes > MAX_TIMER_MINUTES) {
    throw new RangeError(`A timer must be between 1 minute and ${MAX_TIMER_MINUTES / 60} hours`);
  }
  return {
    id: o.id,
    ownerId: o.ownerId,
    kind: "timer",
    ...(o.label ? { label: o.label } : {}),
    startedAt: iso(o.now),
    targetDurationMs: Math.round(o.minutes * 60_000),
    elapsedBeforePauseMs: 0,
    state: "running",
    runningSince: iso(o.now),
  };
}

export function startStopwatch(o: { id: string; ownerId: string; now: number; label?: string }): Timer {
  return {
    id: o.id,
    ownerId: o.ownerId,
    kind: "stopwatch",
    ...(o.label ? { label: o.label } : {}),
    startedAt: iso(o.now),
    elapsedBeforePauseMs: 0,
    state: "running",
    runningSince: iso(o.now),
  };
}

function freeze(t: Timer, now: number, state: Timer["state"]): Timer {
  const { runningSince: _r, ...rest } = t;
  return { ...rest, elapsedBeforePauseMs: Math.round(elapsedMs(t, now)), state };
}

export const pauseTimer = (t: Timer, now: number): Timer => (t.state === "running" ? freeze(t, now, "paused") : t);
export const stopTimer = (t: Timer, now: number): Timer => (t.state === "running" || t.state === "paused" ? freeze(t, now, "stopped") : t);

export function resumeTimer(t: Timer, now: number): Timer {
  if (t.state !== "paused") return t;
  return { ...t, state: "running", runningSince: iso(now) };
}

export function resetStopwatch(t: Timer, _now: number): Timer {
  const { runningSince: _r, ...rest } = t;
  return { ...rest, elapsedBeforePauseMs: 0, state: "paused" };
}

/** Mark a running countdown as finished once its target has passed. */
export function settleTimer(t: Timer, now: number): Timer {
  if (t.kind !== "timer" || t.state !== "running" || remainingMs(t, now) !== 0) return t;
  return freeze(t, now, "finished");
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
