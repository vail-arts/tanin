import { describe, expect, it } from "vitest";
import { toPlanRequest } from "@/core/domain/planning";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { calculatePlan, evaluateAssignments } from "@/core/workload";
import { createDemoAdapter } from "@/data/demo/adapter";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";
import { createMemoryStorage } from "@/data/demo/storage";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const nowIso = NOW.toISOString();
const seed = () => createDemoSeed({ now: NOW });
const req = (ws: WorkspaceSnapshot, teamId: string = DEMO_IDS.physicsTeam) => {
  const r = toPlanRequest(ws, teamId, nowIso);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};
const ms = (iso: string) => Date.parse(iso);
const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

describe("cross-team scheduling", () => {
  it("blocks a member's time that another team has already assigned", () => {
    const ws = seed();
    const riyaWindow = ws.availability.filter((w) => w.memberId === DEMO_IDS.riya).sort((a, b) => ms(a.start) - ms(b.start))[0]!;
    // The other team (circuit) holds Riya for the first 60 minutes of her first free window.
    const slot = { start: riyaWindow.start, end: new Date(ms(riyaWindow.start) + 60 * 60_000).toISOString() };
    const withOther: WorkspaceSnapshot = {
      ...ws,
      assignments: [...ws.assignments.filter((a) => a.taskId !== DEMO_IDS.taskCircuit), { taskId: DEMO_IDS.taskCircuit, memberId: DEMO_IDS.riya, ...slot, locked: false, reasonCodes: ["MANUAL_OVERRIDE"] }],
    };
    const r = req(withOther);
    const riya = r.members.find((m) => m.id === DEMO_IDS.riya)!;
    expect(riya.blockedWindows.some((b) => overlaps(b, slot))).toBe(true);
    const plan = calculatePlan(r);
    if (!plan.ok) throw new Error("plan failed");
    for (const a of plan.value.assignments.filter((x) => x.memberId === DEMO_IDS.riya)) expect(overlaps(a, slot)).toBe(false);
  });

  it("applying a plan in one team marks every team sharing those members as changed", async () => {
    const adapter = createDemoAdapter({ storage: createMemoryStorage(), now: () => NOW });
    await adapter.load();
    const before = await adapter.get("teams", DEMO_IDS.impossibleTeam);
    const preview = await adapter.previewPlan(DEMO_IDS.physicsTeam);
    if (!preview.ok || !before.ok) throw new Error("setup");
    const applied = await adapter.applyPlan(DEMO_IDS.physicsTeam, preview.value.requestRevision, { acknowledgeUnassigned: true });
    if (!applied.ok) throw new Error(applied.error.message);
    const after = applied.value.teams.find((t) => t.id === DEMO_IDS.impossibleTeam)!;
    expect(after.revision).toBeGreaterThan(before.value.revision);
  });
});

describe("locked durations", () => {
  it("reserves the task's full current duration for a lock saved with an older, shorter length", () => {
    const ws = seed();
    const task = ws.tasks.find((t) => t.id === DEMO_IDS.taskResearch)!;
    const window = ws.availability.filter((w) => w.memberId === DEMO_IDS.aarav).sort((a, b) => ms(a.start) - ms(b.start))[0]!;
    const lock = { memberId: DEMO_IDS.aarav, start: window.start, end: new Date(ms(window.start) + 15 * 60_000).toISOString() };
    const edited: WorkspaceSnapshot = { ...ws, tasks: ws.tasks.map((t) => (t.id === task.id ? { ...t, lockedAssignment: lock } : t)) };
    const plan = calculatePlan(req(edited));
    if (!plan.ok) throw new Error("plan failed");
    const a = plan.value.assignments.find((x) => x.taskId === task.id)!;
    expect(a.locked).toBe(true);
    expect((ms(a.end) - ms(a.start)) / 60_000).toBe(task.durationMinutes);
  });
});

describe("stale assignments", () => {
  it("flags an assignment whose length no longer matches the task", () => {
    const ws = seed();
    const a = ws.assignments.find((x) => ws.tasks.find((t) => t.id === x.taskId)?.projectId === DEMO_IDS.physicsProject)!;
    const task = ws.tasks.find((t) => t.id === a.taskId)!;
    const edited: WorkspaceSnapshot = { ...ws, tasks: ws.tasks.map((t) => (t.id === task.id ? { ...t, durationMinutes: task.durationMinutes + 30 } : t)) };
    const r = req(edited);
    const ev = evaluateAssignments(r, r.currentAssignments ?? []);
    expect(ev.violations.some((v) => v.code === "STALE_DURATION" && v.taskId === task.id)).toBe(true);
  });

  it("treats an open task whose slot has already passed as missed and unassigned", () => {
    const ws = seed();
    const task = ws.tasks.find((t) => t.projectId === DEMO_IDS.physicsProject && t.status !== "done")!;
    const past = { start: new Date(NOW.getTime() - 3 * 3600_000).toISOString(), end: new Date(NOW.getTime() - 3 * 3600_000 + task.durationMinutes * 60_000).toISOString() };
    const edited: WorkspaceSnapshot = { ...ws, assignments: [...ws.assignments.filter((x) => x.taskId !== task.id), { taskId: task.id, memberId: DEMO_IDS.nisha, ...past, locked: false, reasonCodes: ["MANUAL_OVERRIDE"] }] };
    const r = req(edited);
    const ev = evaluateAssignments(r, r.currentAssignments ?? []);
    expect(ev.violations.some((v) => v.code === "MISSED_SLOT" && v.taskId === task.id)).toBe(true);
    expect(ev.unassignedTaskIds).toContain(task.id);
  });
});

describe("adapter integrity and permissions", () => {
  const make = async () => {
    const adapter = createDemoAdapter({ storage: createMemoryStorage(), now: () => NOW });
    await adapter.load();
    return adapter;
  };
  const rev = async (adapter: Awaited<ReturnType<typeof make>>, teamId: string = DEMO_IDS.physicsTeam) => {
    const t = await adapter.get("teams", teamId);
    if (!t.ok) throw new Error("team");
    return t.value.revision;
  };

  it("derives an assignment's end from the task's duration, not from the caller", async () => {
    const adapter = await make();
    const task = (await adapter.get("tasks", DEMO_IDS.taskResearch));
    if (!task.ok) throw new Error("task");
    const start = new Date(NOW.getTime() + 26 * 3600_000).toISOString();
    const res = await adapter.setAssignment(DEMO_IDS.taskResearch, { memberId: DEMO_IDS.aarav, start, end: new Date(ms(start) + 5 * 60_000).toISOString(), locked: true }, await rev(adapter));
    if (!res.ok) throw new Error(res.error.message);
    const a = res.value.snapshot.assignments.find((x) => x.taskId === DEMO_IDS.taskResearch)!;
    const t = res.value.snapshot.tasks.find((x) => x.id === DEMO_IDS.taskResearch)!;
    expect((ms(a.end) - ms(a.start)) / 60_000).toBe(task.value.durationMinutes);
    expect(t.lockedAssignment!.end).toBe(a.end);
  });

  it("keeps a locked slot and its assignment in step when the task's duration changes", async () => {
    const adapter = await make();
    const start = new Date(NOW.getTime() + 26 * 3600_000).toISOString();
    const set = await adapter.setAssignment(DEMO_IDS.taskResearch, { memberId: DEMO_IDS.aarav, start, end: start, locked: true }, await rev(adapter));
    if (!set.ok) throw new Error(set.error.message);
    const upd = await adapter.update("tasks", DEMO_IDS.taskResearch, { durationMinutes: 75 });
    if (!upd.ok) throw new Error(upd.error.message);
    const ws = await adapter.load();
    if (!ws.ok) throw new Error("load");
    const a = ws.value.snapshot.assignments.find((x) => x.taskId === DEMO_IDS.taskResearch)!;
    expect((ms(a.end) - ms(a.start)) / 60_000).toBe(75);
    expect(upd.value.lockedAssignment!.end).toBe(a.end);
  });

  it("refuses plan changes from a team member who is not the owner or a manager", async () => {
    const adapter = await make();
    await adapter.switchDemoUser(DEMO_IDS.aarav);
    const r = await rev(adapter);
    const applied = await adapter.applyPlan(DEMO_IDS.physicsTeam, r, { acknowledgeUnassigned: true });
    expect(!applied.ok && applied.error.code).toBe("FORBIDDEN");
    const start = new Date(NOW.getTime() + 26 * 3600_000).toISOString();
    const moved = await adapter.setAssignment(DEMO_IDS.taskResearch, { memberId: DEMO_IDS.aarav, start, end: start, locked: false }, r);
    expect(!moved.ok && moved.error.code).toBe("FORBIDDEN");
  });

  it("refuses edits to another student's profile or free time", async () => {
    const adapter = await make();
    const profile = await adapter.update("profiles", DEMO_IDS.aarav, { displayName: "Not Aarav" });
    expect(!profile.ok && profile.error.code).toBe("FORBIDDEN");
    const ws = await adapter.load();
    if (!ws.ok) throw new Error("load");
    const w = ws.value.snapshot.availability.find((x) => x.memberId === DEMO_IDS.aarav)!;
    const free = await adapter.update("availability", w.id, { end: w.end });
    expect(!free.ok && free.error.code).toBe("FORBIDDEN");
    const created = await adapter.create("availability", { ...w, id: "av-forged" });
    expect(!created.ok && created.error.code).toBe("FORBIDDEN");
  });

  it("refuses task edits from someone outside the team", async () => {
    const adapter = await make();
    await adapter.switchDemoUser(DEMO_IDS.kabir);
    const upd = await adapter.update("tasks", DEMO_IDS.taskResearch, { title: "Hijacked" });
    expect(!upd.ok && upd.error.code).toBe("FORBIDDEN");
  });
});
