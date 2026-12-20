import { describe, expect, it } from "vitest";
import type { WorkspaceChange } from "@/data/adapter";
import { createDemoAdapter } from "@/data/demo/adapter";
import { DEMO_IDS } from "@/data/demo/seed";
import { createMemoryStorage } from "@/data/demo/storage";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const make = () => {
  const storage = createMemoryStorage();
  const adapter = createDemoAdapter({ storage, now: () => NOW });
  const events: WorkspaceChange[] = [];
  adapter.subscribe((c) => events.push(c));
  return { storage, adapter, events };
};
const revisionOf = async (adapter: ReturnType<typeof make>["adapter"], teamId: string = DEMO_IDS.physicsTeam) => {
  const t = await adapter.get("teams", teamId);
  if (!t.ok) throw new Error("team missing");
  return t.value.revision;
};

describe("demo adapter: plan preview", () => {
  it("returns the engine preview without writing anything", async () => {
    const { adapter, storage, events } = make();
    await adapter.load();
    const before = storage.getItem("tanin:demo:workspace");
    const res = await adapter.previewPlan(DEMO_IDS.physicsTeam);
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.requestRevision).toBe(1);
    expect(res.value.changedTaskIds).toContain(DEMO_IDS.taskData);
    expect(res.value.requiresAcknowledgement).toBe(true);
    expect(storage.getItem("tanin:demo:workspace")).toBe(before);
    expect(events).toEqual([]);
  });

  it("answers NOT_FOUND for an unknown team", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.previewPlan("team-nope");
    expect(!res.ok && res.error.code).toBe("NOT_FOUND");
  });
});

describe("demo adapter: apply plan", () => {
  it("W17: refuses a stale revision", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.applyPlan(DEMO_IDS.physicsTeam, 0, { acknowledgeUnassigned: true });
    expect(!res.ok && res.error.code).toBe("STALE_REVISION");
  });

  it("W16: a partial plan needs explicit acknowledgement of unassigned tasks", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.applyPlan(DEMO_IDS.physicsTeam, 1, { acknowledgeUnassigned: false });
    expect(!res.ok && res.error.code).toBe("NEEDS_ACKNOWLEDGEMENT");
    expect(await revisionOf(adapter)).toBe(1);
  });

  it("applies an acknowledged partial plan, bumps the revision, notifies once and emits an event", async () => {
    const { adapter, events } = make();
    await adapter.load();
    const res = await adapter.applyPlan(DEMO_IDS.physicsTeam, 1, { acknowledgeUnassigned: true });
    if (!res.ok) throw new Error(res.error.message);
    const ws = res.value;
    expect(ws.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!.revision).toBe(2);
    const owner = (id: string) => ws.assignments.find((a) => a.taskId === id)?.memberId;
    expect(owner(DEMO_IDS.taskData)).toBe(DEMO_IDS.aarav);
    expect(owner(DEMO_IDS.taskSlides)).toBeUndefined();
    const applied = ws.notifications.filter((n) => n.eventType === "plan_applied");
    expect(applied).toHaveLength(1);
    expect(applied[0]!.entityId).toBe(DEMO_IDS.physicsTeam);
    expect(events).toContainEqual(expect.objectContaining({ type: "plan_applied", teamId: DEMO_IDS.physicsTeam, revision: 2 }));

    const again = await adapter.applyPlan(DEMO_IDS.physicsTeam, 1, { acknowledgeUnassigned: true });
    expect(!again.ok && again.error.code).toBe("STALE_REVISION");
  });

  it("after applying, current workload has no overload and a fresh preview changes nothing", async () => {
    const { adapter } = make();
    await adapter.load();
    await adapter.applyPlan(DEMO_IDS.physicsTeam, 1, { acknowledgeUnassigned: true });
    const res = await adapter.previewPlan(DEMO_IDS.physicsTeam);
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.current.stats.overloadMinutes).toBe(0);
    expect(res.value.changedTaskIds).toEqual([]);
  });

  it("keeps assignments of other projects untouched", async () => {
    const { adapter } = make();
    const loaded = await adapter.load();
    if (!loaded.ok) throw new Error("load");
    const res = await adapter.applyPlan(DEMO_IDS.impossibleTeam, 1, { acknowledgeUnassigned: true });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.assignments).toEqual(loaded.value.snapshot.assignments);
  });

  it("refuses to apply a plan whose locked assignments conflict", async () => {
    const { adapter } = make();
    await adapter.load();
    // Lock the data task onto Nisha, who lacks python.
    const lock = await adapter.setAssignment(
      DEMO_IDS.taskData,
      { memberId: DEMO_IDS.nisha, start: "2026-12-20T13:30:00.000Z", end: "2026-12-20T15:00:00.000Z", locked: true },
      1,
    );
    if (!lock.ok) throw new Error(lock.error.message);
    const res = await adapter.applyPlan(DEMO_IDS.physicsTeam, 2, { acknowledgeUnassigned: true });
    expect(!res.ok && res.error.code).toBe("CONFLICT");
  });
});

describe("demo adapter: manual overrides and revisions", () => {
  it("moves a task manually, reports violations and bumps the revision", async () => {
    const { adapter, events } = make();
    await adapter.load();
    // Riya 18:00-19:30 IST on D1 is 12:30-14:00 UTC; give the data task to Aarav at 19:00 IST (13:30 UTC).
    const res = await adapter.setAssignment(
      DEMO_IDS.taskData,
      { memberId: DEMO_IDS.aarav, start: "2026-12-20T13:30:00.000Z", end: "2026-12-20T15:00:00.000Z", locked: false },
      1,
    );
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.violations).toEqual([]);
    expect(res.value.snapshot.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!.revision).toBe(2);
    expect(res.value.snapshot.tasks.find((t) => t.id === DEMO_IDS.taskData)!.lockedAssignment).toBeUndefined();
    expect(events).toContainEqual(expect.objectContaining({ type: "assignment", teamId: DEMO_IDS.physicsTeam, id: DEMO_IDS.taskData }));
  });

  it("locking writes the task's lockedAssignment, and the engine keeps it", async () => {
    const { adapter } = make();
    await adapter.load();
    const slot = { memberId: DEMO_IDS.aarav, start: "2026-12-20T13:30:00.000Z", end: "2026-12-20T15:00:00.000Z" };
    const res = await adapter.setAssignment(DEMO_IDS.taskData, { ...slot, locked: true }, 1);
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.snapshot.tasks.find((t) => t.id === DEMO_IDS.taskData)!.lockedAssignment).toEqual(slot);
    const preview = await adapter.previewPlan(DEMO_IDS.physicsTeam);
    if (!preview.ok) throw new Error(preview.error.message);
    const data = preview.value.result.assignments.find((a) => a.taskId === DEMO_IDS.taskData)!;
    expect(data).toMatchObject({ ...slot, locked: true });
  });

  it("clearing an assignment removes it and its lock", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.setAssignment(DEMO_IDS.taskData, null, 1);
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.snapshot.assignments.some((a) => a.taskId === DEMO_IDS.taskData)).toBe(false);
  });

  it("rejects overrides with a stale revision or a completed task", async () => {
    const { adapter } = make();
    await adapter.load();
    const stale = await adapter.setAssignment(DEMO_IDS.taskData, null, 7);
    expect(!stale.ok && stale.error.code).toBe("STALE_REVISION");
    await adapter.update("tasks", DEMO_IDS.taskResearch, { status: "done", completedAt: NOW.toISOString() });
    const rev = await revisionOf(adapter);
    const done = await adapter.setAssignment(DEMO_IDS.taskResearch, null, rev);
    expect(!done.ok && done.error.code).toBe("CONFLICT");
  });

  it("bumps the team revision when planning inputs change, so an old preview cannot be applied", async () => {
    const { adapter } = make();
    await adapter.load();
    await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: 45 });
    expect(await revisionOf(adapter)).toBe(2);
    const stale = await adapter.applyPlan(DEMO_IDS.physicsTeam, 1, { acknowledgeUnassigned: true });
    expect(!stale.ok && stale.error.code).toBe("STALE_REVISION");
    const avail = await adapter.list("availability");
    if (!avail.ok) throw new Error("list");
    const aaravWindow = avail.value.find((w) => w.memberId === DEMO_IDS.aarav)!;
    // Students edit only their own free time, so act as Aarav for this change.
    await adapter.switchDemoUser(DEMO_IDS.aarav);
    await adapter.update("availability", aaravWindow.id, { end: new Date(Date.parse(aaravWindow.start) + 3600_000).toISOString() });
    await adapter.switchDemoUser(DEMO_IDS.riya);
    expect(await revisionOf(adapter)).toBe(3);
    // Edits outside planning (a note) leave the revision alone.
    const notes = await adapter.list("notes");
    if (!notes.ok) throw new Error("list");
    await adapter.update("notes", notes.value[0]!.id, { title: "Renamed note" });
    expect(await revisionOf(adapter)).toBe(3);
    expect(await revisionOf(adapter, DEMO_IDS.impossibleTeam)).toBe(1);
  });

  it("a team's revision cannot be set directly through update", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.update("teams", DEMO_IDS.physicsTeam, { revision: 99 });
    expect(res.ok && res.value.revision).toBe(2);
  });
});

describe("demo adapter: overload detection events", () => {
  it("notifies once when a change creates a new overload, deduplicated by event key", async () => {
    const { adapter, events } = make();
    await adapter.load();
    // Applying resolves Riya's overload.
    const applied = await adapter.applyPlan(DEMO_IDS.physicsTeam, 1, { acknowledgeUnassigned: true });
    if (!applied.ok) throw new Error(applied.error.message);
    // Halve Aarav's window: his 90-minute data task now exceeds 60 free minutes.
    const avail = await adapter.list("availability");
    if (!avail.ok) throw new Error("list");
    const w = avail.value.find((x) => x.memberId === DEMO_IDS.aarav)!;
    await adapter.switchDemoUser(DEMO_IDS.aarav);
    const res = await adapter.update("availability", w.id, { end: new Date(Date.parse(w.start) + 60 * 60_000).toISOString() });
    expect(res.ok).toBe(true);
    const all = await adapter.list("notifications");
    if (!all.ok) throw new Error("list");
    const overloads = all.value.filter((n) => n.eventType === "overload_detected");
    expect(overloads).toHaveLength(1);
    expect(overloads[0]!.entityId).toBe(DEMO_IDS.physicsTeam);
    expect(events).toContainEqual(expect.objectContaining({ type: "overload_detected", teamId: DEMO_IDS.physicsTeam }));

    // An unrelated edit while the same overload persists does not notify again.
    await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: 55 });
    const after = await adapter.list("notifications");
    if (!after.ok) throw new Error("list");
    expect(after.value.filter((n) => n.eventType === "overload_detected")).toHaveLength(1);
  });

  it("does not notify on load for the seeded overload", async () => {
    const { adapter } = make();
    const loaded = await adapter.load();
    if (!loaded.ok) throw new Error("load");
    expect(loaded.value.snapshot.notifications.some((n) => n.eventType === "overload_detected")).toBe(false);
  });
});
