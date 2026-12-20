import { describe, expect, it } from "vitest";
import { elapsedMs, pauseTimer, remainingMs, resetStopwatch, resumeTimer, settleTimer, startStopwatch, startTimer, stopTimer } from "@/core/timers";
import { TimerSchema } from "@/core/domain/schemas";

const T0 = Date.parse("2026-12-19T10:00:00.000Z");


describe("timers use real timestamps, not ticks", () => {
  it("a countdown counts from runningSince and survives a reload", () => {
    const t = startTimer({ id: "t1", ownerId: "u", minutes: 40, now: T0 });
    expect(TimerSchema.safeParse(t).success).toBe(true);
    const reloaded = JSON.parse(JSON.stringify(t));
    expect(elapsedMs(reloaded, T0 + 10 * 60_000)).toBe(10 * 60_000);
    expect(remainingMs(reloaded, T0 + 10 * 60_000)).toBe(30 * 60_000);
  });

  it("pause keeps elapsed time and resume continues from it", () => {
    let t = startTimer({ id: "t1", ownerId: "u", minutes: 10, now: T0 });
    t = pauseTimer(t, T0 + 3 * 60_000);
    expect(t.state).toBe("paused");
    expect(t.runningSince).toBeUndefined();
    expect(elapsedMs(t, T0 + 60 * 60_000)).toBe(3 * 60_000);
    t = resumeTimer(t, T0 + 20 * 60_000);
    expect(elapsedMs(t, T0 + 22 * 60_000)).toBe(5 * 60_000);
    expect(TimerSchema.safeParse(t).success).toBe(true);
  });

  it("settles a countdown as finished once its time is up", () => {
    const t = startTimer({ id: "t1", ownerId: "u", minutes: 1, now: T0 });
    expect(settleTimer(t, T0 + 30_000).state).toBe("running");
    const done = settleTimer(t, T0 + 61_000);
    expect(done.state).toBe("finished");
    expect(done.elapsedBeforePauseMs).toBe(60_000);
    expect(remainingMs(done, T0 + 99_000)).toBe(0);
  });

  it("rejects out-of-range durations", () => {
    expect(() => startTimer({ id: "t", ownerId: "u", minutes: 0, now: T0 })).toThrow();
    expect(() => startTimer({ id: "t", ownerId: "u", minutes: 24 * 60 + 1, now: T0 })).toThrow();
  });

  it("stopwatch counts up, pauses, stops and resets", () => {
    let s = startStopwatch({ id: "s", ownerId: "u", now: T0 });
    expect(elapsedMs(s, T0 + 5000)).toBe(5000);
    s = pauseTimer(s, T0 + 5000);
    s = resumeTimer(s, T0 + 9000);
    expect(elapsedMs(s, T0 + 10_000)).toBe(6000);
    s = stopTimer(s, T0 + 10_000);
    expect(s.state).toBe("stopped");
    expect(elapsedMs(s, T0 + 99_000)).toBe(6000);
    s = resetStopwatch(s, T0 + 20_000);
    expect(s.state).toBe("paused");
    expect(elapsedMs(s, T0 + 30_000)).toBe(0);
    expect(TimerSchema.safeParse(s).success).toBe(true);
  });
});
