import { describe, expect, it } from "vitest";
import { createDemoAdapter } from "@/data/demo/adapter";
import { createMemoryStorage } from "@/data/demo/storage";

// Before onboarding there is no local workspace. Background calls (the due-reminder check runs after every load)
// must answer NOT_FOUND instead of rejecting, or the page reports an uncaught error.
describe("local adapter before onboarding", () => {
  const make = () => createDemoAdapter({ storage: createMemoryStorage(), storageKey: "tanin:test:local", mode: "local", seed: null });

  it("answers NOT_FOUND from load", async () => {
    const res = await make().load();
    expect(res.ok ? null : res.error.code).toBe("NOT_FOUND");
  });

  it("answers NOT_FOUND from processDue instead of throwing", async () => {
    const res = await make().processDue();
    expect(res.ok ? null : res.error.code).toBe("NOT_FOUND");
  });

  it("answers NOT_FOUND from list instead of throwing", async () => {
    const res = await make().list("personalTasks");
    expect(res.ok ? null : res.error.code).toBe("NOT_FOUND");
  });
});
