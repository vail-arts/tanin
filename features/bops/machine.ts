/**
 * BOPS state machine (docs/BOPS_SPEC.md "State machine"). Pure reducer, so the rules are unit-tested:
 * idle → listening (hold) → processing (release with a transcript) → responding → idle.
 * Notifications queue by priority and are deduplicated by event key; they never interrupt listening or processing.
 */
import { BOPS_EVENT_PRIORITY, type BopsEventPriority } from "./types";

export interface QueuedNotice {
  readonly eventKey: string;
  readonly priority: BopsEventPriority;
}

export interface BopsState {
  readonly primary: "idle" | "listening" | "processing" | "responding";
  readonly overlay: "none" | "notification" | "error";
  readonly pendingText: string | null;
  readonly voiceBlocked: boolean;
  readonly queue: readonly QueuedNotice[];
  readonly current: QueuedNotice | null;
  readonly seen: readonly string[];
}

export type BopsAction =
  | { type: "HOLD_START" }
  | { type: "HOLD_END"; transcript?: string }
  | { type: "HOLD_CANCEL" }
  | { type: "SUBMIT"; text: string }
  | { type: "RESULT_READY" }
  | { type: "REPLY_FINISHED" }
  | { type: "DISMISS" }
  | { type: "PERMISSION_DENIED" }
  | { type: "NOTIFY"; eventKey: string; priority: BopsEventPriority }
  | { type: "NEXT_NOTIFICATION" };

export const initialBopsState: BopsState = { primary: "idle", overlay: "none", pendingText: null, voiceBlocked: false, queue: [], current: null, seen: [] };

const rank = (p: BopsEventPriority) => BOPS_EVENT_PRIORITY.indexOf(p);

export function bopsReducer(s: BopsState, a: BopsAction): BopsState {
  switch (a.type) {
    case "HOLD_START":
      return s.primary === "processing" ? s : { ...s, primary: "listening", overlay: "none", pendingText: null };
    case "HOLD_END":
      if (s.primary !== "listening") return s;
      return a.transcript?.trim() ? { ...s, primary: "processing", pendingText: a.transcript.trim() } : { ...s, primary: "idle" };
    case "HOLD_CANCEL":
      return s.primary === "listening" ? { ...s, primary: "idle" } : s;
    case "SUBMIT":
      return a.text.trim() ? { ...s, primary: "processing", overlay: "none", pendingText: a.text.trim() } : s;
    case "RESULT_READY":
      return s.primary === "processing" ? { ...s, primary: "responding", pendingText: null } : s;
    case "REPLY_FINISHED":
      return s.primary === "responding" ? { ...s, primary: "idle" } : s;
    case "DISMISS":
      return { ...s, primary: "idle", overlay: "none", current: null };
    case "PERMISSION_DENIED":
      return { ...s, primary: "idle", overlay: "error", voiceBlocked: true };
    case "NOTIFY": {
      if (s.seen.includes(a.eventKey) || s.queue.some((q) => q.eventKey === a.eventKey) || s.current?.eventKey === a.eventKey) return s;
      const queue = [...s.queue, { eventKey: a.eventKey, priority: a.priority }].sort((x, y) => rank(x.priority) - rank(y.priority));
      return { ...s, queue };
    }
    case "NEXT_NOTIFICATION": {
      if (s.primary === "listening" || s.primary === "processing" || s.queue.length === 0) return s;
      const [next, ...rest] = s.queue;
      return { ...s, overlay: "notification", current: next!, queue: rest, seen: [...s.seen, next!.eventKey].slice(-200) };
    }
  }
}

/** Is local minute-of-day inside quiet hours (which may wrap past midnight)? */
export function inQuietHours(q: { start: string; end: string } | undefined, minuteOfDay: number): boolean {
  if (!q) return false;
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const s = m(q.start);
  const e = m(q.end);
  if (s === e) return false;
  return s < e ? minuteOfDay >= s && minuteOfDay < e : minuteOfDay >= s || minuteOfDay < e;
}
