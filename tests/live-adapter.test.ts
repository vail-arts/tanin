import { describe, expect, it, vi } from "vitest";


describe("live adapter without credentials", () => {

  it("refuses every call with LIVE_UNAVAILABLE instead of returning shared data", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.resetModules();
    const { createLiveAdapter, LIVE_MODE_CONFIGURED } = await import("@/data/live/adapter");
    vi.unstubAllEnvs();
    expect(LIVE_MODE_CONFIGURED).toBe(false);
    const live = createLiveAdapter();
    for (const res of [await live.load(), await live.list("tasks"), await live.update("tasks", "x", {}), await live.applyPlan("t", 1, { acknowledgeUnassigned: true })]) {
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("LIVE_UNAVAILABLE");
    }
  });
});
