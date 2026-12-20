import { describe, expect, it } from "vitest";
import { createDemoAdapter } from "@/data/demo/adapter";
import { createMemoryStorage } from "@/data/demo/storage";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const make = () => createDemoAdapter({ storage: createMemoryStorage(), now: () => NOW });

describe("demo adapter remove", () => {
  it("removes the current user's own personal task", async () => {
    const adapter = make();
    const loaded = await adapter.load();
    if (!loaded.ok) throw new Error("load failed");
    const mine = loaded.value.snapshot.personalTasks.find((t) => t.ownerId === loaded.value.snapshot.currentUserId)!;
    const res = await adapter.remove("personalTasks", mine.id);
    expect(res.ok).toBe(true);
    const after = await adapter.get("personalTasks", mine.id);
    expect(!after.ok && after.error.code).toBe("NOT_FOUND");
  });

  it("refuses to remove another person's commitment", async () => {
    const adapter = make();
    const loaded = await adapter.load();
    if (!loaded.ok) throw new Error("load failed");
    const ws = loaded.value.snapshot;
    const other = ws.commitments.find((c) => c.ownerId !== ws.currentUserId)!;
    const res = await adapter.remove("commitments", other.id);
    expect(!res.ok && res.error.code).toBe("FORBIDDEN");
  });

  it("refuses collections that are not removable from the client, such as teams", async () => {
    const adapter = make();
    const loaded = await adapter.load();
    if (!loaded.ok) throw new Error("load failed");
    const res = await adapter.remove("teams" as never, loaded.value.snapshot.teams[0]!.id);
    expect(!res.ok && res.error.code).toBe("FORBIDDEN");
  });

  it("bumps the team revision when a member's availability window is removed", async () => {
    const adapter = make();
    const loaded = await adapter.load();
    if (!loaded.ok) throw new Error("load failed");
    const ws = loaded.value.snapshot;
    const win = ws.availability.find((a) => a.memberId === ws.currentUserId)!;
    const team = ws.teams.find((t) => ws.teamMembers.some((m) => m.teamId === t.id && m.profileId === ws.currentUserId))!;
    const res = await adapter.remove("availability", win.id);
    expect(res.ok).toBe(true);
    const t = await adapter.get("teams", team.id);
    expect(t.ok && t.value.revision).toBe(team.revision + 1);
  });
});
