import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PlanRequest } from "@/core/domain/types";
import { calculatePlanDetailed, compareStats, evaluateAssignments, naiveRoundRobin } from "@/core/workload";
import { skewedManual } from "./helpers/baselines";
import { REALISTIC_CASES, STRESS_CASE, synthesize } from "./helpers/synthetic";

const fixtures = JSON.parse(readFileSync(new URL("../docs/WORKLOAD_FIXTURES.json", import.meta.url), "utf8")) as {
  fixtures: { id: string; request: PlanRequest }[];
};

const cases: { name: string; req: PlanRequest }[] = [
  ...fixtures.fixtures.map((f) => ({ name: `fixture:${f.id}`, req: f.request })),
  ...REALISTIC_CASES.map((c) => ({ name: `synthetic:${c.seed}`, req: synthesize(c) })),
];

describe("synthetic generator", () => {
  it("is deterministic and stays inside the realistic team range", () => {
    expect(JSON.stringify(synthesize(REALISTIC_CASES[0]!))).toBe(JSON.stringify(synthesize(REALISTIC_CASES[0]!)));
    for (const c of REALISTIC_CASES) {
      const req = synthesize(c);
      expect(req.members.length).toBeGreaterThanOrEqual(2);
      expect(req.members.length).toBeLessThanOrEqual(8);
      expect(req.tasks.length).toBeGreaterThanOrEqual(5);
      expect(req.tasks.length).toBeLessThanOrEqual(30);
    }
  });
});

describe("engine versus naive baselines on identical inputs", () => {
  it("the engine never produces a hard-constraint violation; every unassigned task has a reason", () => {
    for (const { name, req } of cases) {
      const res = calculatePlanDetailed(req);
      if (!res.ok) throw new Error(`${name}: ${JSON.stringify(res.errors)}`);
      const audit = evaluateAssignments(req, res.value.result.assignments);
      expect({ name, violations: audit.violations }).toEqual({ name, violations: [] });
      for (const u of res.value.result.unassigned) expect(u.reasonCodes.length, `${name}:${u.taskId}`).toBeGreaterThan(0);
    }
  });

  it("is deterministic: the same request gives byte-identical output", () => {
    for (const { req } of cases) {
      expect(JSON.stringify(calculatePlanDetailed(req))).toBe(JSON.stringify(calculatePlanDetailed(req)));
    }
  });

  it("the bounded improvement never makes the plan worse than the greedy and stays within its attempt budget", () => {
    for (const { req } of cases) {
      const res = calculatePlanDetailed(req);
      if (!res.ok || !res.value.improvement) throw new Error("expected improvement report");
      const { greedyStats, finalStats, attempts } = res.value.improvement;
      expect(compareStats(finalStats, greedyStats)).toBeLessThanOrEqual(0);
      expect(attempts).toBeLessThanOrEqual(100);
    }
  });

  it("naive round-robin and a skewed manual plan violate constraints on the same inputs", () => {
    let rr = 0;
    let skew = 0;
    for (const { req } of cases) {
      rr += evaluateAssignments(req, naiveRoundRobin(req)).violations.length;
      skew += evaluateAssignments(req, skewedManual(req)).violations.length;
    }
    expect(rr).toBeGreaterThan(0);
    expect(skew).toBeGreaterThan(0);
  });
});

describe("stress fixture", () => {
  it("plans a large synthetic team within bounded time and without violations", () => {
    const req = synthesize(STRESS_CASE);
    const t0 = performance.now();
    const res = calculatePlanDetailed(req);
    const elapsed = performance.now() - t0;
    if (!res.ok) throw new Error(JSON.stringify(res.errors));
    expect(evaluateAssignments(req, res.value.result.assignments).violations).toEqual([]);
    // Generous ceiling for slow CI machines; measured numbers live in docs/BASELINE_RESULTS.md.
    expect(elapsed).toBeLessThan(30_000);
  });
});
