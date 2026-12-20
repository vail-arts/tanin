/**
 * Baseline comparison report (WORKLOAD_ENGINE.md "Evidence and evaluation", TESTING.md).
 * Runs four strategies on identical inputs and writes the measured numbers to docs/BASELINE_RESULTS.md.
 * Nothing here is estimated: every figure in the output file comes from this run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { expect, it } from "vitest";
import type { Assignment, PlanRequest } from "@/core/domain/types";
import { ALGORITHM_VERSION, calculatePlan, evaluateAssignments, IMPROVEMENT_LIMITS, naiveRoundRobin, SCORE_WEIGHTS } from "@/core/workload";
import { skewedManual } from "../tests/helpers/baselines";
import { REALISTIC_CASES, STRESS_CASE, synthesize, type SyntheticCase } from "../tests/helpers/synthetic";

type Strategy = "Skewed manual" | "Round-robin" | "Greedy" | "Greedy + bounded improvement";
const STRATEGIES: Strategy[] = ["Skewed manual", "Round-robin", "Greedy", "Greedy + bounded improvement"];
const RUNS = 5;

function run(strategy: Strategy, req: PlanRequest): Assignment[] {
  switch (strategy) {
    case "Skewed manual":
      return skewedManual(req);
    case "Round-robin":
      return naiveRoundRobin(req);
    case "Greedy": {
      const r = calculatePlan(req, { improve: false });
      if (!r.ok) throw new Error("invalid request");
      return [...r.value.assignments];
    }
    case "Greedy + bounded improvement": {
      const r = calculatePlan(req);
      if (!r.ok) throw new Error("invalid request");
      return [...r.value.assignments];
    }
  }
}

interface Row {
  tasks: number;
  placed: number;
  cleanTasks: number;
  unassigned: number;
  skillTasks: number;
  skillMatched: number;
  violations: number;
  overloadedMembers: number;
  overloadMinutes: number;
  maxUtil: number;
  spread: number;
  medianMs: number;
}

function measure(strategy: Strategy, req: PlanRequest): Row {
  const times: number[] = [];
  let assignments: Assignment[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    assignments = run(strategy, req);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const ev = evaluateAssignments(req, assignments);
  const open = req.tasks.filter((t) => t.status !== "done" && !t.lockedAssignment);
  const placedIds = new Set(assignments.map((a) => a.taskId));
  const badTasks = new Set(ev.violations.map((v) => v.taskId).filter(Boolean));
  const byId = new Map(req.tasks.map((t) => [t.id, t]));
  const memberById = new Map(req.members.map((m) => [m.id, m]));
  let skillTasks = 0;
  let skillMatched = 0;
  for (const a of assignments) {
    const t = byId.get(a.taskId);
    if (!t || t.requiredSkills.length === 0) continue;
    skillTasks++;
    const m = memberById.get(a.memberId);
    if (m && t.requiredSkills.every((r) => (m.skills.find((s) => s.id === r.skillId)?.level ?? 0) >= r.minimum)) skillMatched++;
  }
  return {
    tasks: open.length,
    placed: placedIds.size,
    cleanTasks: [...placedIds].filter((id) => !badTasks.has(id)).length,
    unassigned: open.filter((t) => !placedIds.has(t.id)).length,
    skillTasks,
    skillMatched,
    violations: ev.violations.length,
    overloadedMembers: ev.stats.overloadedMembers,
    overloadMinutes: ev.stats.overloadMinutes,
    maxUtil: ev.stats.maxUtilisation,
    spread: ev.stats.utilisationSpread,
    medianMs: times[Math.floor(times.length / 2)]!,
  };
}

const sum = (rows: Row[], k: keyof Row) => rows.reduce((s, r) => s + r[k], 0);
const mean = (rows: Row[], k: keyof Row) => (rows.length ? sum(rows, k) / rows.length : 0);
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);

function table(title: string, rows: Map<Strategy, Row[]>, note: string): string {
  const out = [`### ${title}`, "", note, "", "| Strategy | Tasks placed | Placed without violation | Unassigned | Skill match (placed tasks needing a skill) | Hard violations | Overloaded members | Overload minutes | Mean max utilisation % | Mean utilisation spread (pp) | Median runtime per case (ms) |", "|---|---|---|---|---|---|---|---|---|---|---|"];
  for (const s of STRATEGIES) {
    const r = rows.get(s)!;
    const skillTasks = sum(r, "skillTasks");
    out.push(
      `| ${s} | ${sum(r, "placed")}/${sum(r, "tasks")} | ${sum(r, "cleanTasks")} | ${sum(r, "unassigned")} | ${sum(r, "skillMatched")}/${skillTasks} | ${sum(r, "violations")} | ${sum(r, "overloadedMembers")} | ${sum(r, "overloadMinutes")} | ${f1(mean(r, "maxUtil"))} | ${f1(mean(r, "spread"))} | ${f2(mean(r, "medianMs"))} |`,
    );
  }
  return out.join("\n");
}

function demandVsCapacity(reqs: PlanRequest[]): string {
  let demand = 0;
  let capacity = 0;
  for (const req of reqs) {
    demand += req.tasks.filter((t) => t.status !== "done").reduce((s, t) => s + t.durationMinutes, 0);
    const res = calculatePlan(req, { improve: false });
    if (res.ok) capacity += res.value.metrics.reduce((s, m) => s + m.capacityMinutes, 0);
  }
  return `Total task minutes ${demand}; total free member minutes in the horizon ${capacity} (ratio ${(demand / Math.max(capacity, 1)).toFixed(2)}).`;
}

function reasonBreakdown(reqs: PlanRequest[]): string {
  const counts = new Map<string, number>();
  for (const req of reqs) {
    const res = calculatePlan(req);
    if (!res.ok) continue;
    for (const u of res.value.unassigned) for (const code of u.reasonCodes) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => `${c} ${n}`);
  return parts.length ? `Reason codes on the engine's unassigned tasks (a task can carry several): ${parts.join(", ")}.` : "The engine left no task unassigned.";
}

function collect(reqs: PlanRequest[]): Map<Strategy, Row[]> {
  return new Map(STRATEGIES.map((s) => [s, reqs.map((r) => measure(s, r))]));
}

it("writes docs/BASELINE_RESULTS.md from measured runs", () => {
  const fixtures = (JSON.parse(readFileSync(new URL("../docs/WORKLOAD_FIXTURES.json", import.meta.url), "utf8")) as { fixtures: { id: string; request: PlanRequest }[] }).fixtures;
  const realistic = REALISTIC_CASES.map(synthesize);
  const stress = synthesize(STRESS_CASE);

  const fixtureRows = collect(fixtures.map((f) => f.request));
  const realisticRows = collect(realistic);
  const stressRows = collect([stress]);

  for (const s of ["Greedy", "Greedy + bounded improvement"] as const) {
    expect(sum(realisticRows.get(s)!, "violations")).toBe(0);
    expect(sum(stressRows.get(s)!, "violations")).toBe(0);
  }

  const describeCase = (c: SyntheticCase) => `seed ${c.seed}, ${c.members} members, ${c.tasks} tasks, ${c.days} days`;
  const cpu = os.cpus()[0]?.model ?? "unknown CPU";
  const md = [
    "# Workload engine baseline results",
    "",
    `Generated by \`npm run baseline\` (bench/baseline.report.ts) on ${new Date().toISOString().slice(0, 10)}. Every number below comes from that run; rerun the command to reproduce on another machine.`,
    "",
    `- Algorithm: \`${ALGORITHM_VERSION}\`, score weights skill ${SCORE_WEIGHTS.skill}, balance ${SCORE_WEIGHTS.balance}, slack ${SCORE_WEIGHTS.slack}; improvement budget ${IMPROVEMENT_LIMITS.maxAttempts} attempts.`,
    `- Machine: ${cpu}, ${os.cpus().length} logical CPUs, Node ${process.version}, ${os.platform()} ${os.arch()}. Runtime is the median of ${RUNS} runs per case, in a Vitest worker (not a browser).`,
    "- Inputs: identical requests for every strategy. Fixtures from docs/WORKLOAD_FIXTURES.json; synthetic teams from tests/helpers/synthetic.ts (seeded PRNG, no real people).",
    "- Hard violations are counted by the same audit (`evaluateAssignments`) for every strategy: skill gap, outside availability or inside blocked time, overlap, after deadline, before a dependency finishes, dependency unassigned, and member over capacity.",
    "- Skewed manual: every task to the member with the most skills, back to back. Round-robin: tasks by id dealt to members in turn, back to back from each member's first free minute; it ignores skills, deadlines, dependencies and blocked time, so it always places every task, and its plans are not feasible.",
    "- Utilisation spread is the population standard deviation of utilisation % across members with positive capacity (percentage points). Lower is a more even share of each person's own free time.",
    "",
    table("Specification fixtures", fixtureRows, `${fixtures.length} fixtures: ${fixtures.map((f) => f.id).join(", ")}. ${demandVsCapacity(fixtures.map((f) => f.request))}`),
    "",
    reasonBreakdown(fixtures.map((f) => f.request)),
    "",
    table("Realistic synthetic teams", realisticRows, `${realistic.length} teams with 2 to 8 members and 5 to 30 tasks (seeds ${REALISTIC_CASES[0]!.seed} to ${REALISTIC_CASES.at(-1)!.seed}). ${demandVsCapacity(realistic)}`),
    "",
    reasonBreakdown(realistic),
    "",
    table("Stress fixture", stressRows, `One team: ${describeCase(STRESS_CASE)}. ${demandVsCapacity([stress])}`),
    "",
    reasonBreakdown([stress]),
    "",
    "## Reading the numbers",
    "",
    "- The engine places fewer tasks than the naive baselines because it refuses to place a task where it would break a rule. Each task it leaves out has a reason code (for example NO_CAPACITY, SKILL_GAP, DEADLINE_CONFLICT or BLOCKED_DEPENDENCY).",
    "- Unassigned counts are not proof that no valid plan exists. Some tasks need a skill nobody on the team has (SKILL_GAP) or a dependency that could not be placed (BLOCKED_DEPENDENCY); others may fit in a plan the greedy plus bounded improvement does not find. The engine is a heuristic and its plans are not claimed to be optimal.",
    "- The bounded improvement costs up to 100 extra greedy runs. On the stress fixture that is the difference between the two engine runtimes; on realistic teams it stays in milliseconds.",
    "",
  ].join("\n");
  writeFileSync(new URL("../docs/BASELINE_RESULTS.md", import.meta.url), md);
});
