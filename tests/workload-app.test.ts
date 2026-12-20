import { describe, expect, it } from "vitest";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { memberWorkload, teamPreview, teamWorkload } from "@/core/workload/app";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const nowIso = NOW.toISOString();
const seed = () => createDemoSeed({ now: NOW });

describe("teamWorkload (current persisted plan, shared by UI and BOPS)", () => {
  it("reports Riya's seeded overload and the violations of the manual plan", () => {
    const res = teamWorkload(seed(), DEMO_IDS.physicsTeam, nowIso);
    if (!res.ok) throw new Error(JSON.stringify(res.errors));
    const riya = res.value.metrics.find((m) => m.memberId === DEMO_IDS.riya)!;
    expect(riya).toMatchObject({ capacityMinutes: 90, assignedMinutes: 180, overloadMinutes: 90, utilisationPercent: 200 });
    expect(res.value.overloadedMemberIds).toEqual([DEMO_IDS.riya]);
    const codes = res.value.violations.map((v) => v.code);
    expect(codes).toContain("OUTSIDE_AVAILABILITY");
    expect(codes).toContain("OVER_CAPACITY");
    expect(res.value.revision).toBe(1);
  });

  it("returns structured errors instead of fabricated numbers for an unknown team", () => {
    const res = teamWorkload(seed(), "team-nope", nowIso);
    expect(res.ok).toBe(false);
  });
});

describe("teamPreview (pure what-if, nothing is written)", () => {
  it("rebalances the seed: Aarav takes the data task, slides stay unassigned and review is blocked", () => {
    const ws = seed();
    const before = JSON.stringify(ws);
    const res = teamPreview(ws, DEMO_IDS.physicsTeam, nowIso);
    if (!res.ok) throw new Error(JSON.stringify(res.errors));
    const owner = (id: string) => res.value.result.assignments.find((a) => a.taskId === id)?.memberId;
    expect(owner(DEMO_IDS.taskPrototype)).toBe(DEMO_IDS.riya);
    expect(owner(DEMO_IDS.taskData)).toBe(DEMO_IDS.aarav);
    expect(owner(DEMO_IDS.taskResearch)).toBe(DEMO_IDS.nisha);
    const reasons = Object.fromEntries(res.value.result.unassigned.map((u) => [u.taskId, u.reasonCodes]));
    expect(reasons[DEMO_IDS.taskSlides]).toContain("NO_CAPACITY");
    expect(reasons[DEMO_IDS.taskReview]).toEqual(["BLOCKED_DEPENDENCY"]);
    expect(res.value.requiresAcknowledgement).toBe(true);
    expect(res.value.changedTaskIds).toContain(DEMO_IDS.taskData);
    expect(res.value.currentMetrics.find((m) => m.memberId === DEMO_IDS.riya)?.overloadMinutes).toBe(90);
    expect(res.value.proposedStats.overloadMinutes).toBe(0);
    expect(JSON.stringify(ws)).toBe(before);
  });

  it("W11: a pending invitee is never planned, but accepting adds capacity", () => {
    const ws = seed();
    const pending = teamPreview(ws, DEMO_IDS.physicsTeam, nowIso);
    if (!pending.ok) throw new Error("expected ok");
    expect(pending.value.result.assignments.some((a) => a.memberId === DEMO_IDS.kabir)).toBe(false);

    const accepted: WorkspaceSnapshot = {
      ...ws,
      teamMembers: [...ws.teamMembers, { id: "tm-physics-kabir", teamId: DEMO_IDS.physicsTeam, profileId: DEMO_IDS.kabir, role: "member", joinedAt: nowIso }],
    };
    const res = teamPreview(accepted, DEMO_IDS.physicsTeam, nowIso);
    if (!res.ok) throw new Error("expected ok");
    const owner = (id: string) => res.value.result.assignments.find((a) => a.taskId === id)?.memberId;
    expect(owner(DEMO_IDS.taskSlides)).toBe(DEMO_IDS.kabir);
    expect(owner(DEMO_IDS.taskReview)).toBe(DEMO_IDS.kabir);
    expect(res.value.result.unassigned).toEqual([]);
    expect(res.value.requiresAcknowledgement).toBe(false);
  });

  it("W12: marking a member unavailable for the preview removes them from planning", () => {
    const res = teamPreview(seed(), DEMO_IDS.physicsTeam, nowIso, { unavailableMemberIds: [DEMO_IDS.aarav] });
    if (!res.ok) throw new Error("expected ok");
    expect(res.value.result.assignments.some((a) => a.memberId === DEMO_IDS.aarav)).toBe(false);
    expect(res.value.result.unassigned.map((u) => u.taskId)).toContain(DEMO_IDS.taskData);
    expect(res.value.scenarioApplied).toBe(true);
  });

  it("W13: an earlier project deadline shrinks the horizon for the preview only", () => {
    const ws = seed();
    const team = ws.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!;
    const earlier = new Date(new Date(team.dueAt).getTime() - 2 * 24 * 3600_000).toISOString();
    const res = teamPreview(ws, DEMO_IDS.physicsTeam, nowIso, { projectDueAt: earlier });
    if (!res.ok) throw new Error("expected ok");
    for (const a of res.value.result.assignments) expect(new Date(a.end).getTime()).toBeLessThanOrEqual(new Date(earlier).getTime());
    expect(ws.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!.dueAt).toBe(team.dueAt);
  });

  it("rejects a what-if deadline later than the real deadline", () => {
    const ws = seed();
    const team = ws.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!;
    const later = new Date(new Date(team.dueAt).getTime() + 3600_000).toISOString();
    const res = teamPreview(ws, DEMO_IDS.physicsTeam, nowIso, { projectDueAt: later });
    expect(res.ok).toBe(false);
  });

  it("reports the impossible team honestly: the only qualified member has no time", () => {
    const res = teamPreview(seed(), DEMO_IDS.impossibleTeam, nowIso);
    if (!res.ok) throw new Error("expected ok");
    expect(res.value.result.assignments).toEqual([]);
    expect(res.value.result.unassigned).toEqual([{ taskId: DEMO_IDS.taskCircuit, reasonCodes: ["NO_CAPACITY"] }]);
    expect(res.value.requiresAcknowledgement).toBe(true);
  });
});

describe("memberWorkload (am I overloaded?)", () => {
  it("summarises one member across their teams", () => {
    const res = memberWorkload(seed(), DEMO_IDS.riya, nowIso);
    const physics = res.find((r) => r.teamId === DEMO_IDS.physicsTeam)!;
    expect(physics.metric).toMatchObject({ assignedMinutes: 180, overloadMinutes: 90 });
    expect(res.map((r) => r.teamId).sort()).toEqual([DEMO_IDS.impossibleTeam, DEMO_IDS.physicsTeam].sort());
  });
});
