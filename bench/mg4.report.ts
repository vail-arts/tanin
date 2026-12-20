import { it, expect } from "vitest";
import { writeFileSync } from "node:fs";
import type { PlanRequest, Assignment } from "@/core/domain/types";
import { calculatePlan, evaluateAssignments, naiveRoundRobin } from "@/core/workload";
import { skewedManual } from "../tests/helpers/baselines";
import { synthesize } from "../tests/helpers/synthetic";

// Reproducible uniform draws with replacement. Same serial per-person clock as round robin.
function randomAllocation(req: PlanRequest): Assignment[] {
  let state = 42;
  const cursor = req.members.map(m => Date.parse(m.availableWindows[0]?.start ?? req.horizon.start));
  return req.tasks.map(t => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const i = Math.floor(req.members.length * state / 2 ** 32);
    const start = cursor[i]!;
    const end = cursor[i] = start + t.durationMinutes * 60000;
    return { taskId: t.id, memberId: req.members[i]!.id, start: new Date(start).toISOString(), end: new Date(end).toISOString(), locked: false, reasonCodes: ["RANDOM"] };
  });
}

it("compares four allocation strategies on identical seeded projects", () => {
  const rows = [];
  for (const members of [5, 10, 30, 100]) {
    const req = synthesize({ members, tasks: 2 * members, days: 5, seed: 4700 + members });
    const strategies = {
      manual: () => skewedManual(req),
      random: () => randomAllocation(req),
      roundRobin: () => naiveRoundRobin(req),
      tanin: () => {
        const plan = calculatePlan(req);
        if (!plan.ok) throw Error(JSON.stringify(plan.errors));
        return plan.value.assignments;
      },
    };
    for (const [method, run] of Object.entries(strategies)) {
      const assignments = run(); // warm up
      const timings = Array.from({length: 5}, () => {
        const t = performance.now();
        run();
        return +(performance.now() - t).toFixed(3);
      }).sort((a,b) => a - b);
      const {stats, violations} = evaluateAssignments(req, assignments);
      if (method === "tanin") expect(violations).toEqual([]);
      const skilled = req.tasks.filter(t => t.requiredSkills.length);
      const matched = skilled.filter(t => assignments.some(a => a.taskId === t.id) && !violations.some(v => v.taskId === t.id && v.code === "SKILL_GAP"));
      rows.push({ members, method, tasks: req.tasks.length, unassigned: stats.unassignedCount, violations: violations.length,
        overloadMin: stats.overloadMinutes, late: violations.filter(v => v.code === "AFTER_DEADLINE").length,
        skills: matched.length + "/" + skilled.length, spread: +stats.utilisationSpread.toFixed(2), peak: +stats.maxUtilisation.toFixed(2), medianMs: timings[2], timings });
    }
  }
  writeFileSync("docs/mg4-"+(process.env.MG4_STAGE === "before" ? "before" : "after")+".json",JSON.stringify(rows,null,2)+"\n");
});
