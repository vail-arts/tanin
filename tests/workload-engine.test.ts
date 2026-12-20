import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PlanRequest, PlanResult } from "@/core/domain/types";
import {
  ALGORITHM_VERSION,
  calculatePlan,
  calculatePlanDetailed,
  computeWorkload,
  ENGINE_STATUS,
  evaluateAssignments,
  validateRequest,
} from "@/core/workload";
import { at, member, request, task } from "./helpers/workload";

const fixtures = JSON.parse(readFileSync(new URL("../docs/WORKLOAD_FIXTURES.json", import.meta.url), "utf8")) as {
  fixtures: { id: string; request: PlanRequest; expected: Record<string, unknown> }[];
};
const fixture = (id: string) => fixtures.fixtures.find((f) => f.id === id)!;

function plan(req: unknown, opts?: { improve?: boolean }): PlanResult {
  const res = calculatePlan(req, opts);
  if (!res.ok) throw new Error(JSON.stringify(res.errors));
  return res.value;
}
const owner = (p: PlanResult) => Object.fromEntries(p.assignments.map((a) => [a.taskId, a.memberId]));
const unassignedIds = (p: PlanResult) => p.unassigned.map((u) => u.taskId).sort();
const reasons = (p: PlanResult, id: string) => p.unassigned.find((u) => u.taskId === id)?.reasonCodes ?? [];

/** Hard-constraint audit used by many tests: never overlap, never outside free time, never late, never before deps. */
function expectNoHardViolations(req: PlanRequest, p: PlanResult) {
  const ev = evaluateAssignments(req, p.assignments);
  expect(ev.violations.filter((v) => v.code !== "OVER_CAPACITY")).toEqual([]);
}

describe("engine status", () => {
  it("is implemented and versioned", () => {
    expect(ENGINE_STATUS.implemented).toBe(true);
    expect(ALGORITHM_VERSION).toMatch(/^1\.\d+\.\d+/);
  });
});

describe("WORKLOAD_FIXTURES.json", () => {
  it("greedy_counterexample: greedy alone gives t1 to b and leaves t2, t3 unassigned", () => {
    const f = fixture("greedy_counterexample");
    const p = plan(f.request, { improve: false });
    expect(owner(p)).toEqual({ t1: "b" });
    expect(unassignedIds(p)).toEqual(["t2", "t3"]);
    expect(reasons(p, "t3")).toContain("BLOCKED_DEPENDENCY");
  });

  it("greedy_counterexample: the bounded improvement finds the feasible plan t1:a, t2:b, t3:c (W20)", () => {
    const f = fixture("greedy_counterexample");
    const p = plan(f.request);
    expect(owner(p)).toEqual({ t1: "a", t2: "b", t3: "c" });
    expect(p.unassigned).toEqual([]);
    expect(p.canApply).toBe(true);
    expectNoHardViolations(f.request, p);
  });

  it("no_capacity: the only qualified member has no time, so nothing is assigned and utilisation is null (W08)", () => {
    const f = fixture("no_capacity");
    const p = plan(f.request);
    expect(unassignedIds(p)).toEqual(["t1"]);
    expect(reasons(p, "t1")).toContain("NO_CAPACITY");
    const a = p.metrics.find((m) => m.memberId === "a")!;
    expect(a).toMatchObject({ capacityMinutes: 0, assignedMinutes: 0, utilisationPercent: null, overloadMinutes: 0 });
  });

  it("capacity_proportional: all feasible with the predicted greedy assignment", () => {
    const f = fixture("capacity_proportional");
    const p = plan(f.request);
    expect(owner(p)).toEqual({ t1: "b", t2: "a", t3: "b" });
    expect(p.metrics.reduce((s, m) => s + m.assignedMinutes, 0)).toBe(180);
    expect(p.metrics.reduce((s, m) => s + m.capacityMinutes, 0)).toBe(360);
    expectNoHardViolations(f.request, p);
  });
});

describe("W01 skills and uneven time", () => {
  const req = request(
    [member("a", { code: 4 }, [["09:00", "10:00"]]), member("b", { code: 3 }, [["09:00", "13:00"]])],
    [task("t1", 60, "13:00", { skills: { code: 3 } }), task("t2", 60, "13:00", { skills: { code: 3 } }), task("t3", 60, "13:00", { skills: { code: 4 } })],
  );
  const p = plan(req);
  it("assigns every task within free windows and skill thresholds", () => {
    expect(p.unassigned).toEqual([]);
    expect(owner(p).t3).toBe("a");
    expectNoHardViolations(req, p);
  });
  it("reports correct metrics", () => {
    const byId = Object.fromEntries(p.metrics.map((m) => [m.memberId, m]));
    expect(byId.a!.capacityMinutes).toBe(60);
    expect(byId.b!.capacityMinutes).toBe(240);
    expect(byId.a!.assignedMinutes + byId.b!.assignedMinutes).toBe(180);
    for (const m of p.metrics) expect(m.utilisationPercent).toBeCloseTo((100 * m.assignedMinutes) / m.capacityMinutes, 6);
  });
  it("explains each assignment with computed evidence", () => {
    for (const a of p.assignments) {
      expect(a.reasonCodes.length).toBeGreaterThan(0);
      expect(a.evidence).toBeDefined();
      expect(a.score).toBeGreaterThan(0);
    }
  });
});

describe("W02 missing mandatory skill", () => {
  it("leaves the task unassigned with a skill reason", () => {
    const p = plan(request([member("a", { design: 5 }, [["09:00", "12:00"]])], [task("t1", 60, "12:00", { skills: { code: 3 } })]));
    expect(reasons(p, "t1")).toEqual(expect.arrayContaining(["SKILL_GAP"]));
    expect(p.assignments).toEqual([]);
  });
});

describe("W03/W04 blocked academic time", () => {
  const req = request(
    [member("a", { x: 3 }, [["09:00", "13:00"]], [["10:00", "11:00"], ["10:30", "11:30"]])],
    [task("t1", 60, "13:00"), task("t2", 60, "13:00"), task("t3", 60, "13:00")],
  );
  const p = plan(req);
  it("never overlaps blocked time and counts overlapping blocks once", () => {
    expect(p.metrics[0]!.capacityMinutes).toBe(240 - 90);
    for (const a of p.assignments) {
      const s = Date.parse(a.start), e = Date.parse(a.end);
      expect(e <= Date.parse(at("10:00")) || s >= Date.parse(at("11:30"))).toBe(true);
    }
    expectNoHardViolations(req, p);
  });
  it("schedules what fits and reports the rest honestly", () => {
    expect(p.assignments).toHaveLength(2); // 09-10 and 11:30-12:30; only 30 free minutes remain
    expect(reasons(p, "t3")).toEqual(["NO_CAPACITY"]);
  });
});

describe("W05 duration longer than any contiguous slot", () => {
  it("is unassigned and never split", () => {
    const p = plan(request([member("a", {}, [["09:00", "10:00"], ["11:00", "12:00"]])], [task("t1", 90, "13:00")]));
    expect(reasons(p, "t1")).toEqual(expect.arrayContaining(["NO_CONTIGUOUS_SLOT"]));
    expect(p.assignments).toEqual([]);
  });
});

describe("W06 dependency finishes after the successor's deadline", () => {
  it("reports a deadline reason and never orders work invalidly", () => {
    const req = request([member("a", {}, [["09:00", "13:00"]])], [task("t1", 120, "13:00"), task("t2", 60, "10:30", { dependencyIds: ["t1"] })]);
    const p = plan(req);
    expect(owner(p).t1).toBe("a");
    expect(reasons(p, "t2")).toEqual(expect.arrayContaining(["DEADLINE_CONFLICT"]));
    expectNoHardViolations(req, p);
  });
});

describe("W07 invalid dependency graph", () => {
  it("rejects a missing dependency with a validation error and no plan", () => {
    const res = calculatePlan(request([member("a", {}, [["09:00", "12:00"]])], [task("t1", 30, "12:00", { dependencyIds: ["ghost"] })]));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.map((e) => e.code)).toContain("MISSING_DEPENDENCY");
  });
  it("rejects a cycle", () => {
    const res = calculatePlan(
      request([member("a", {}, [["09:00", "12:00"]])], [task("t1", 30, "12:00", { dependencyIds: ["t2"] }), task("t2", 30, "12:00", { dependencyIds: ["t1"] })]),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.map((e) => e.code)).toContain("DEPENDENCY_CYCLE");
  });
});

describe("W09 invalid fixed assignments", () => {
  const lockA = { memberId: "a", start: at("09:00"), end: at("10:00") };
  it("reports overlapping locks as a conflict and blocks apply", () => {
    const p = plan(request([member("a", {}, [["09:00", "12:00"]])], [task("t1", 60, "12:00", { lockedAssignment: lockA }), task("t2", 60, "12:00", { lockedAssignment: { ...lockA, start: at("09:30"), end: at("10:30") } })]));
    expect(p.conflicts.map((c) => c.code)).toContain("LOCK_OVERLAP");
    expect(p.canApply).toBe(false);
    // locks are reported, not silently moved or removed
    expect(p.assignments.filter((a) => a.locked)).toHaveLength(2);
  });
  it("reports a lock that ends after the deadline", () => {
    const p = plan(request([member("a", {}, [["09:00", "12:00"]])], [task("t1", 60, "09:30", { lockedAssignment: lockA })]));
    expect(p.conflicts.map((c) => c.code)).toContain("LOCK_AFTER_DEADLINE");
    expect(p.canApply).toBe(false);
  });
  it("reports a lock outside the member's free time and a lock to a non-member", () => {
    const p = plan(
      request([member("a", {}, [["11:00", "12:00"]])], [task("t1", 60, "12:00", { lockedAssignment: lockA }), task("t2", 60, "12:00", { lockedAssignment: { ...lockA, memberId: "gone" } })]),
    );
    expect(p.conflicts.map((c) => c.code).sort()).toEqual(["LOCK_NOT_MEMBER", "LOCK_OUTSIDE_AVAILABILITY"]);
  });
});

describe("W10 completed and locked in-progress work", () => {
  const req = request(
    [member("a", {}, [["09:00", "13:00"]]), member("b", {}, [["09:00", "13:00"]])],
    [
      task("done", 60, "13:00", { status: "done", completedAt: at("08:00") }),
      task("wip", 60, "13:00", { status: "in_progress", lockedAssignment: { memberId: "a", start: at("09:00"), end: at("10:00") } }),
      task("next", 60, "13:00", { dependencyIds: ["done", "wip"] }),
    ],
  );
  const p = plan(req);
  it("keeps the lock exactly and never schedules completed work", () => {
    const wip = p.assignments.find((a) => a.taskId === "wip")!;
    expect(wip).toMatchObject({ memberId: "a", start: at("09:00"), end: at("10:00"), locked: true });
    expect(p.assignments.some((a) => a.taskId === "done")).toBe(false);
  });
  it("starts dependants after the locked work finishes", () => {
    const next = p.assignments.find((a) => a.taskId === "next")!;
    expect(Date.parse(next.start)).toBeGreaterThanOrEqual(Date.parse(at("10:00")));
    expectNoHardViolations(req, p);
  });
});

describe("W12/W13 what-if inputs produce a new preview without touching the original", () => {
  const base = request([member("a", { x: 3 }, [["09:00", "11:00"]]), member("b", { x: 3 }, [["09:00", "11:00"]])], [task("t1", 60, "11:00", { skills: { x: 3 } }), task("t2", 120, "11:00", { skills: { x: 3 } })]);
  it("moves eligible work or flags it when a member becomes unavailable", () => {
    const before = plan(base);
    expect(before.unassigned).toEqual([]);
    const without = plan({ ...base, members: base.members.filter((m) => m.id !== "b") });
    expect(without.assignments.every((a) => a.memberId === "a")).toBe(true);
    expect(without.unassigned.length).toBe(1);
  });
  it("re-evaluates against a shortened deadline", () => {
    const shorter = plan({ ...base, projectDueAt: at("10:00"), horizon: { ...base.horizon, end: at("10:00") } });
    expect(unassignedIds(shorter)).toEqual(["t2"]);
    // b has only 60 free minutes before the new deadline: lack of time, not lack of skill
    expect(reasons(shorter, "t2")).toEqual(["NO_CAPACITY"]);
  });
});

describe("W14 determinism", () => {
  const req = request(
    [member("b", { x: 3 }, [["09:00", "13:00"]]), member("a", { x: 3 }, [["09:00", "13:00"]])],
    [task("t2", 60, "13:00", { skills: { x: 3 } }), task("t1", 60, "13:00", { skills: { x: 3 } }), task("t3", 30, "13:00")],
  );
  it("gives identical results for repeated runs and for shuffled input order", () => {
    const one = plan(req);
    expect(plan(req)).toEqual(one);
    expect(plan({ ...req, members: [...req.members].reverse(), tasks: [...req.tasks].reverse() })).toEqual(one);
  });
});

describe("W15 invalid data", () => {
  it("returns structured errors for invalid durations, levels and duplicates", () => {
    const res = calculatePlan({
      ...request([member("a", {}, [["09:00", "12:00"]]), member("a", {}, [["09:00", "12:00"]])], [task("t1", 30, "12:00"), task("t1", 30, "12:00")]),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.map((e) => e.code)).toEqual(expect.arrayContaining(["DUPLICATE_MEMBER", "DUPLICATE_TASK"]));
    const bad = validateRequest({ ...request([], [task("t1", 0, "12:00")]) });
    expect(bad.ok).toBe(false);
  });
});

describe("W18 boundaries", () => {
  it("allows a task to end exactly at its deadline and adjacent tasks to touch", () => {
    const req = request([member("a", {}, [["09:00", "11:00"]])], [task("t1", 60, "10:00"), task("t2", 60, "11:00")]);
    const p = plan(req);
    expect(p.assignments.map((a) => [a.taskId, a.start, a.end])).toEqual([
      ["t1", at("09:00"), at("10:00")],
      ["t2", at("10:00"), at("11:00")],
    ]);
  });
});

describe("W19 DST-crossing windows", () => {
  it("uses UTC instants so a window across a clock change has its true length", () => {
    // 2026-03-08 06:00Z to 08:00Z spans the New York DST jump; still 120 real minutes.
    const req: PlanRequest = {
      projectId: "p",
      revision: 1,
      projectDueAt: "2026-03-08T12:00:00Z",
      horizon: { start: "2026-03-08T05:00:00Z", end: "2026-03-08T12:00:00Z" },
      members: [{ id: "a", role: "member", skills: [], availableWindows: [{ start: "2026-03-08T06:00:00Z", end: "2026-03-08T08:00:00Z" }], blockedWindows: [] }],
      tasks: [{ ...task("t1", 120, "13:00"), dueAt: "2026-03-08T12:00:00Z" }],
    };
    const p = plan(req);
    expect(p.metrics[0]!.capacityMinutes).toBe(120);
    expect(p.assignments[0]).toMatchObject({ start: "2026-03-08T06:00:00.000Z", end: "2026-03-08T08:00:00.000Z" });
  });
});

describe("W21 genuinely impossible chain", () => {
  it("never claims an impossible schedule is feasible", () => {
    const req = request(
      [member("a", {}, [["09:00", "10:00"]])],
      [task("t1", 60, "10:00"), task("t2", 60, "10:30", { dependencyIds: ["t1"] }), task("t3", 30, "11:00", { dependencyIds: ["t2"] })],
    );
    const p = plan(req);
    expect(owner(p)).toEqual({ t1: "a" });
    expect(unassignedIds(p)).toEqual(["t2", "t3"]);
    expect(reasons(p, "t3")).toContain("BLOCKED_DEPENDENCY");
    expectNoHardViolations(req, p);
  });
});

describe("partial plans and canApply", () => {
  it("a feasible partial plan can be applied only with acknowledgement (flag exposed)", () => {
    const p = plan(request([member("a", {}, [["09:00", "10:00"]])], [task("t1", 60, "12:00"), task("t2", 60, "12:00")]));
    expect(p.unassigned).toHaveLength(1);
    expect(p.canApply).toBe(true);
  });
  it("there are no members at all", () => {
    const p = plan(request([], [task("t1", 60, "12:00")]));
    expect(reasons(p, "t1")).toEqual(["NO_ELIGIBLE_MEMBER"]);
  });
});

describe("computeWorkload and evaluateAssignments (current plan)", () => {
  const req = request(
    [member("r", { fe: 4 }, [["18:00", "19:30"]]), member("s", { py: 4 }, [["19:00", "21:00"]])],
    [task("proto", 90, "22:00", { skills: { fe: 3 } }), task("data", 90, "22:00", { skills: { py: 3 } })],
    {
      currentAssignments: [
        { taskId: "proto", memberId: "r", start: at("18:00"), end: at("19:30"), locked: false, reasonCodes: ["MANUAL"] },
        { taskId: "data", memberId: "r", start: at("19:30"), end: at("21:00"), locked: false, reasonCodes: ["MANUAL"] },
      ],
    },
  );
  it("measures the manual overload with the same calculation", () => {
    const res = computeWorkload(req);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const r = res.value.find((m) => m.memberId === "r")!;
    expect(r).toMatchObject({ capacityMinutes: 90, assignedMinutes: 180, utilisationPercent: 200, overloadMinutes: 90 });
  });
  it("lists every violated constraint of the manual plan", () => {
    const ev = evaluateAssignments(req, req.currentAssignments!);
    const codes = ev.violations.map((v) => `${v.code}:${v.taskId ?? ""}`).sort();
    expect(codes).toEqual(["OUTSIDE_AVAILABILITY:data", "OVER_CAPACITY:", "SKILL_GAP:data"].sort());
  });
});

describe("diagnostics", () => {
  it("records why each candidate was rejected", () => {
    const res = calculatePlanDetailed(request([member("a", { x: 1 }, [["09:00", "10:00"]]), member("b", { x: 5 }, [])], [task("t1", 30, "12:00", { skills: { x: 3 } })]));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const cands = res.value.diagnostics.t1!;
    expect(cands).toEqual([
      expect.objectContaining({ memberId: "a", outcome: "rejected", reason: "SKILL_GAP" }),
      expect.objectContaining({ memberId: "b", outcome: "rejected", reason: "NO_CAPACITY" }),
    ]);
  });
});
