import { describe, expect, it } from "vitest";
import { bopsReducer, initialBopsState, inQuietHours } from "@/features/bops/machine";

const s0 = initialBopsState;

describe("BOPS state machine", () => {
  it("hold starts listening, release moves to processing with the transcript, result shows a response", () => {
    let s = bopsReducer(s0, { type: "HOLD_START" });
    expect(s.primary).toBe("listening");
    s = bopsReducer(s, { type: "HOLD_END", transcript: "start a 25 minute timer" });
    expect(s.primary).toBe("processing");
    expect(s.pendingText).toBe("start a 25 minute timer");
    s = bopsReducer(s, { type: "RESULT_READY" });
    expect(s.primary).toBe("responding");
    expect(bopsReducer(s, { type: "DISMISS" }).primary).toBe("idle");
  });

  it("releasing with no transcript or cancelling returns to idle and never processes", () => {
    const listening = bopsReducer(s0, { type: "HOLD_START" });
    expect(bopsReducer(listening, { type: "HOLD_END" }).primary).toBe("idle");
    expect(bopsReducer(listening, { type: "HOLD_CANCEL" }).primary).toBe("idle");
  });

  it("a second release cannot execute twice", () => {
    const processing = bopsReducer(bopsReducer(s0, { type: "HOLD_START" }), { type: "HOLD_END", transcript: "help" });
    const again = bopsReducer(processing, { type: "HOLD_END", transcript: "help" });
    expect(again).toBe(processing);
  });

  it("permission denied shows the text fallback state", () => {
    const s = bopsReducer(bopsReducer(s0, { type: "HOLD_START" }), { type: "PERMISSION_DENIED" });
    expect(s.primary).toBe("idle");
    expect(s.overlay).toBe("error");
    expect(s.voiceBlocked).toBe(true);
  });

  it("queues notifications by priority, dedupes by event key, and does not interrupt a command", () => {
    let s = bopsReducer(s0, { type: "HOLD_START" });
    s = bopsReducer(s, { type: "NOTIFY", eventKey: "a", priority: "celebration" });
    s = bopsReducer(s, { type: "NOTIFY", eventKey: "b", priority: "reminder" });
    s = bopsReducer(s, { type: "NOTIFY", eventKey: "b", priority: "reminder" });
    expect(s.primary).toBe("listening");
    expect(s.queue.map((q) => q.eventKey)).toEqual(["b", "a"]);
    s = bopsReducer(bopsReducer(s, { type: "HOLD_CANCEL" }), { type: "NEXT_NOTIFICATION" });
    expect(s.overlay).toBe("notification");
    expect(s.current?.eventKey).toBe("b");
    expect(s.queue.map((q) => q.eventKey)).toEqual(["a"]);
  });

  it("quiet hours span midnight", () => {
    const q = { start: "22:00", end: "07:00" };
    expect(inQuietHours(q, 23 * 60)).toBe(true);
    expect(inQuietHours(q, 6 * 60)).toBe(true);
    expect(inQuietHours(q, 12 * 60)).toBe(false);
    expect(inQuietHours(undefined, 23 * 60)).toBe(false);
  });
});
