/**
 * Deterministic constraint-aware greedy scheduler with a bounded improvement pass (docs/WORKLOAD_ENGINE.md).
 * Not an LLM, not globally optimal. Every assignment carries the computed evidence that chose it, and every
 * unassigned task carries the reasons no member could take it.
 */
import type { Assignment, PlanRequest, PlanResult, Task, WorkloadMetric } from "@/core/domain/types";
import { toIso } from "@/core/domain/time";
import { clip, contains, earliestSlot, type Iv, minutesBetween, MINUTE_MS, overlaps, subtractIntervals, totalMinutes } from "./intervals";

export const ALGORITHM_VERSION = "1.1.0-greedy+bounded";
export const SCORE_WEIGHTS = { skill: 0.45, balance: 0.35, slack: 0.2 } as const;
export const IMPROVEMENT_LIMITS = { maxAttempts: 100 } as const;
const EPS = 1e-9;

export type UnassignedReason =
  | "NO_ELIGIBLE_MEMBER"
  | "SKILL_GAP"
  | "NO_CONTIGUOUS_SLOT"
  | "DEADLINE_CONFLICT"
  | "BLOCKED_DEPENDENCY"
  | "LOCK_CONFLICT"
  | "NO_CAPACITY";

export interface CandidateDiagnostic {
  readonly memberId: string;
  readonly outcome: "chosen" | "eligible" | "rejected";
  readonly reason?: UnassignedReason;
  readonly score?: number;
  readonly start?: string;
  readonly end?: string;
}

export type Diagnostics = Record<string, readonly CandidateDiagnostic[]>;

// ---------- preparation ----------

export interface Prepared {
  readonly req: PlanRequest;
  readonly horizon: Iv;
  readonly members: readonly PlanRequest["members"][number][];
  readonly memberById: ReadonlyMap<string, PlanRequest["members"][number]>;
  /** Capacity windows: availability clipped to the horizon minus the union of blocked time. */
  readonly capacity: ReadonlyMap<string, readonly Iv[]>;
  readonly capacityMinutes: ReadonlyMap<string, number>;
  readonly tasks: readonly Task[];
  readonly taskById: ReadonlyMap<string, Task>;
  readonly order: readonly Task[];
  readonly eligible: ReadonlyMap<string, Prepared["members"]>;
  readonly deadline: ReadonlyMap<string, number>;
}

const ms = (iso: string) => Date.parse(iso);
const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function prepare(req: PlanRequest): Prepared {
  const horizon: Iv = { s: ms(req.horizon.start), e: Math.min(ms(req.horizon.end), ms(req.projectDueAt)) };
  const members = [...req.members].sort(byId);
  const capacity = new Map<string, Iv[]>();
  const capacityMinutes = new Map<string, number>();
  for (const m of members) {
    const avail = clip(m.availableWindows.map((w) => ({ s: ms(w.start), e: ms(w.end) })), horizon);
    const free = subtractIntervals(avail, m.blockedWindows.map((w) => ({ s: ms(w.start), e: ms(w.end) })));
    capacity.set(m.id, free);
    capacityMinutes.set(m.id, totalMinutes(free));
  }
  const tasks = [...req.tasks].sort(byId);
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  // Effective deadline: own due, project due, horizon end, and the start of any locked successor.
  const deadline = new Map<string, number>();
  for (const t of tasks) deadline.set(t.id, Math.min(ms(t.dueAt), horizon.e));
  for (const t of tasks) {
    if (!t.lockedAssignment || t.status === "done") continue;
    for (const d of t.dependencyIds) deadline.set(d, Math.min(deadline.get(d)!, ms(t.lockedAssignment.start)));
  }
  // A trial changes finish times, never the priority of ready tasks. Compute the
  // topological order once. Failed ancestors are propagated in this same order.
  const pending = tasks.filter(t => t.status !== "done" && !t.lockedAssignment)
    .sort((a, b) => deadline.get(a.id)! - deadline.get(b.id)! || b.priority - a.priority || byId(a, b));
  const waiting = new Set(pending.map(t => t.id));
  const order: Task[] = [];
  const eligible = new Map<string, Prepared["members"]>();
  while (pending.length) {
    const index = pending.findIndex(t => t.dependencyIds.every(d => !waiting.has(d)));
    if (index < 0) throw new Error("Expected validated acyclic dependencies");
    const t = pending.splice(index, 1)[0]!;
    waiting.delete(t.id);
    order.push(t);
    eligible.set(t.id, t.requiredSkills.length ? members.filter(m => meetsSkills(m, t)) : members);
  }
  return { req, horizon, order, eligible, members, memberById: new Map(members.map((m) => [m.id, m])), capacity, capacityMinutes, tasks, taskById, deadline };
}

const skillLevel = (m: PlanRequest["members"][number], skillId: string) => m.skills.find((s) => s.id === skillId)?.level ?? 0;
export const meetsSkills = (m: PlanRequest["members"][number], t: Task) => t.requiredSkills.every((r) => skillLevel(m, r.skillId) >= r.minimum);

// ---------- greedy ----------

export interface GreedyOutcome {
  readonly result: PlanResult;
  readonly diagnostics: Diagnostics;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function runGreedy(P: Prepared, pins: ReadonlyMap<string, string> = new Map(), detailed = true): GreedyOutcome {
  const free = new Map<string, Iv[]>([...P.capacity].map(([k, v]) => [k, [...v]]));
  const load = new Map<string, number>(P.members.map((m) => [m.id, 0]));
  const finish = new Map<string, number>();
  const failed = new Set<string>();
  const assignments: Assignment[] = [];
  const unassigned: PlanResult["unassigned"][number][] = [];
  const conflicts: PlanResult["conflicts"][number][] = [];
  const diagnostics: Record<string, CandidateDiagnostic[]> = Object.create(null);
  const conflict = (code: string, taskIds: string[], memberIds: string[], message: string) => conflicts.push({ code, taskIds, memberIds, message });

  // 1. Completed work is historical: it only provides finish times for dependants.
  for (const t of P.tasks) {
    if (t.status === "done") finish.set(t.id, t.completedAt ? ms(t.completedAt) : Number.NEGATIVE_INFINITY);
  }

  // 2. Fixed (locked) work is preserved exactly; invalid locks are reported, never moved or removed.
  const fixedByMember = new Map<string, { taskId: string; iv: Iv }[]>();
  for (const t of P.tasks) {
    const lock = t.lockedAssignment;
    if (!lock || t.status === "done") continue;
    // The lock fixes the member and start; the length is always the task's current duration (a lock saved before
    // the task was re-estimated must not reserve the old length).
    const iv: Iv = { s: ms(lock.start), e: ms(lock.start) + t.durationMinutes * MINUTE_MS };
    finish.set(t.id, iv.e);
    assignments.push({ taskId: t.id, memberId: lock.memberId, start: lock.start, end: new Date(iv.e).toISOString(), locked: true, reasonCodes: ["LOCKED"] });
    if (iv.e <= P.horizon.s) {
      failed.add(t.id);
      conflict("LOCK_MISSED_SLOT", [t.id], [lock.memberId], `${t.title} is still open but its locked time has passed. Unlock or reschedule it.`);
      continue;
    }
    const inHorizon: Iv = { s: Math.max(iv.s, P.horizon.s), e: iv.e };
    const m = P.memberById.get(lock.memberId);
    if (!m) {
      failed.add(t.id);
      conflict("LOCK_NOT_MEMBER", [t.id], [lock.memberId], `${t.title} is locked to someone who is not an accepted member`);
      continue;
    }
    if (!meetsSkills(m, t)) conflict("LOCK_SKILL_GAP", [t.id], [m.id], `${t.title} is locked to a member below the required skill level`);
    if (!contains(P.capacity.get(m.id)!, inHorizon)) conflict("LOCK_OUTSIDE_AVAILABILITY", [t.id], [m.id], `${t.title} is locked outside the member's free project time`);
    if (iv.e > Math.min(ms(t.dueAt), P.horizon.e)) conflict("LOCK_AFTER_DEADLINE", [t.id], [m.id], `${t.title} is locked to finish after its deadline`);
    for (const other of fixedByMember.get(m.id) ?? []) {
      if (overlaps(other.iv, iv)) conflict("LOCK_OVERLAP", [other.taskId, t.id], [m.id], `Two locked tasks overlap for the same member`);
    }
    fixedByMember.set(m.id, [...(fixedByMember.get(m.id) ?? []), { taskId: t.id, iv }]);
    free.set(m.id, subtractIntervals(free.get(m.id)!, [inHorizon]));
    load.set(m.id, load.get(m.id)! + Math.round((inHorizon.e - inHorizon.s) / MINUTE_MS));
  }
  for (const t of P.tasks) {
    const lock = t.lockedAssignment;
    if (!lock || t.status === "done") continue;
    for (const d of t.dependencyIds) {
      const pred = P.taskById.get(d)!;
      const predFinish = pred.status === "done" || pred.lockedAssignment ? finish.get(d) : undefined;
      if (predFinish !== undefined && predFinish > ms(lock.start)) {
        conflict("LOCK_BEFORE_DEPENDENCY", [d, t.id], [lock.memberId], `${t.title} is locked to start before ${pred.title} finishes`);
      }
    }
  }

  // 3. Greedy over the topological ready set: earliest effective deadline, higher priority, then task id.
  for (const t of P.order) {
    if (t.dependencyIds.some(d => failed.has(d))) {
      failed.add(t.id);
      unassigned.push({ taskId: t.id, reasonCodes: ["BLOCKED_DEPENDENCY"] });
      diagnostics[t.id] = [];
    } else schedule(t);
  }

  function schedule(t: Task) {
    const readyMs = Math.max(P.horizon.s, ...t.dependencyIds.map((d) => finish.get(d)!));
    const deadline = P.deadline.get(t.id)!;
    const pinned = pins.get(t.id);
    const fixed = pinned === undefined ? undefined : P.memberById.get(pinned);
    const pool = pinned !== undefined ? (fixed ? [fixed] : []) : detailed ? P.members : P.eligible.get(t.id)!;
    const diag: CandidateDiagnostic[] = [];
    type Cand = { memberId: string; slot: Iv; S: number; B: number; E: number; score: number; projected: number };
    let best: Cand | undefined;
    let second: Cand | undefined;
    const better = (a: Cand, b: Cand) => Math.abs(a.score - b.score) > EPS
      ? a.score > b.score
      : (a.slot.e - b.slot.e || a.projected - b.projected || (a.memberId < b.memberId ? -1 : 1)) < 0;
    for (const m of pool) {
      if ((detailed || pinned !== undefined) && !meetsSkills(m, t)) {
        if (detailed) diag.push({ memberId: m.id, outcome: "rejected", reason: "SKILL_GAP" });
        continue;
      }
      const C = P.capacityMinutes.get(m.id)!;
      if (C === 0) {
        if (detailed) diag.push({ memberId: m.id, outcome: "rejected", reason: "NO_CAPACITY" });
        continue;
      }
      const memberFree = free.get(m.id)!;
      const slot = earliestSlot(memberFree, readyMs, deadline, t.durationMinutes);
      if (!slot) {
        if (!detailed) continue;
        const later = earliestSlot(memberFree, readyMs, P.horizon.e, t.durationMinutes);
        const reason: UnassignedReason =
          readyMs >= deadline || later
            ? "DEADLINE_CONFLICT"
            : minutesBetween(memberFree, readyMs, deadline) < t.durationMinutes
              ? "NO_CAPACITY"
              : "NO_CONTIGUOUS_SLOT";
        if (detailed) diag.push({ memberId: m.id, outcome: "rejected", reason });
        continue;
      }
      const L = load.get(m.id)!;
      if (L + t.durationMinutes > C) {
        if (detailed) diag.push({ memberId: m.id, outcome: "rejected", reason: "NO_CAPACITY" });
        continue;
      }
      const S = t.requiredSkills.length === 0 ? 1 : clamp01(t.requiredSkills.reduce((s, r) => s + skillLevel(m, r.skillId) / 5, 0) / t.requiredSkills.length);
      const B = clamp01(1 - (L + t.durationMinutes) / C);
      const E = clamp01((deadline - slot.e) / Math.max(deadline - readyMs, MINUTE_MS));
      const score = SCORE_WEIGHTS.skill * S + SCORE_WEIGHTS.balance * B + SCORE_WEIGHTS.slack * E;
      const candidate = { memberId: m.id, slot, S, B, E, score, projected: (L + t.durationMinutes) / C };
      if (!best || better(candidate, best)) {
        second = best;
        best = candidate;
      } else if (!second || better(candidate, second)) second = candidate;
      if (detailed) diag.push({ memberId: m.id, outcome: "eligible", score, start: toIso(slot.s), end: toIso(slot.e) });
    }
    if (detailed) diagnostics[t.id] = diag.map(d => d.memberId === best?.memberId ? { ...d, outcome: "chosen" } : d);
    if (!best) {
      failed.add(t.id);
      let reasons: string[];
      if (pool.length === 0) reasons = ["NO_ELIGIBLE_MEMBER"];
      else if (diag.every((d) => d.reason === "SKILL_GAP")) reasons = ["SKILL_GAP"];
      else reasons = [...new Set(diag.filter((d) => d.reason && d.reason !== "SKILL_GAP").map((d) => d.reason!))].sort();
      unassigned.push({ taskId: t.id, reasonCodes: reasons });
      return;
    }
    free.set(best.memberId, subtractIntervals(free.get(best.memberId)!, [best.slot]));
    load.set(best.memberId, load.get(best.memberId)! + t.durationMinutes);
    finish.set(t.id, best.slot.e);

    const reasonCodes = [
      t.requiredSkills.length ? "SKILL_MATCH" : "NO_SKILL_REQUIRED",
      pinned !== undefined ? "IMPROVEMENT_MOVE" : !second ? "ONLY_FEASIBLE_MEMBER" : second && Math.abs(second.score - best.score) <= EPS ? "TIE_BREAK" : "HIGHEST_SCORE",
    ];
    assignments.push({
      taskId: t.id,
      memberId: best.memberId,
      start: toIso(best.slot.s),
      end: toIso(best.slot.e),
      score: best.score,
      locked: false,
      reasonCodes,
      evidence: { requiredSkillsMatched: t.requiredSkills.length, skillScore: best.S, projectedUtilisation: best.projected, slackScore: best.E },
    });
  }

  for (const t of P.tasks) {
    if (!t.lockedAssignment || t.status === "done") continue;
    const missing = t.dependencyIds.filter((d) => failed.has(d));
    if (missing.length) conflict("LOCK_DEPENDENCY_UNSCHEDULED", [...missing, t.id], [t.lockedAssignment.memberId], `${t.title} is locked but a task it depends on cannot be scheduled`);
  }

  const result: PlanResult = {
    projectId: P.req.projectId,
    requestRevision: P.req.revision,
    algorithmVersion: ALGORITHM_VERSION,
    assignments: assignments.sort((a, b) => (a.taskId < b.taskId ? -1 : 1)),
    unassigned: unassigned.sort((a, b) => (a.taskId < b.taskId ? -1 : 1)),
    conflicts: conflicts.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.taskIds.join() < b.taskIds.join() ? -1 : 1)),
    metrics: metricsFor(P, load),
    canApply: conflicts.length === 0,
  };
  return { result, diagnostics };
}

export function metricsFor(P: Prepared, load: ReadonlyMap<string, number>): WorkloadMetric[] {
  return P.members.map((m) => {
    const C = P.capacityMinutes.get(m.id)!;
    const L = load.get(m.id) ?? 0;
    return { memberId: m.id, capacityMinutes: C, assignedMinutes: L, utilisationPercent: C > 0 ? (100 * L) / C : null, overloadMinutes: Math.max(0, L - C) };
  });
}

// ---------- statistics and comparison ----------

export interface PlanStats {
  readonly unassignedCount: number;
  readonly unassignedHighPriority: number;
  readonly maxUtilisation: number;
  /** Population standard deviation of utilisation % across members with positive capacity. */
  readonly utilisationSpread: number;
  readonly overloadedMembers: number;
  readonly overloadMinutes: number;
  readonly assignedMinutes: number;
  readonly capacityMinutes: number;
  readonly aggregateFinishMinutes: number;
}

export function planStats(P: Prepared, metrics: readonly WorkloadMetric[], assignments: readonly Assignment[], unassignedTaskIds: readonly string[]): PlanStats {
  const utils = metrics.filter((m) => m.capacityMinutes > 0).map((m) => m.utilisationPercent ?? 0);
  const mean = utils.length ? utils.reduce((s, u) => s + u, 0) / utils.length : 0;
  return {
    unassignedCount: unassignedTaskIds.length,
    unassignedHighPriority: unassignedTaskIds.filter((id) => P.taskById.get(id)?.priority === 3).length,
    maxUtilisation: utils.length ? Math.max(...utils) : 0,
    utilisationSpread: utils.length ? Math.sqrt(utils.reduce((s, u) => s + (u - mean) ** 2, 0) / utils.length) : 0,
    overloadedMembers: metrics.filter((m) => m.overloadMinutes > 0).length,
    overloadMinutes: metrics.reduce((s, m) => s + m.overloadMinutes, 0),
    assignedMinutes: metrics.reduce((s, m) => s + m.assignedMinutes, 0),
    capacityMinutes: metrics.reduce((s, m) => s + m.capacityMinutes, 0),
    aggregateFinishMinutes: Math.round(assignments.reduce((s, a) => s + (ms(a.end) - P.horizon.s), 0) / MINUTE_MS),
  };
}

/** Lexicographic order from WORKLOAD_ENGINE.md: negative when `a` is strictly better. */
export function compareStats(a: PlanStats, b: PlanStats): number {
  const keys: (keyof PlanStats)[] = ["unassignedHighPriority", "unassignedCount", "maxUtilisation", "utilisationSpread", "aggregateFinishMinutes"];
  for (const k of keys) {
    const d = a[k] - b[k];
    if (Math.abs(d) > EPS) return d;
  }
  return 0;
}

const statsOf = (P: Prepared, r: PlanResult) => planStats(P, r.metrics, r.assignments, r.unassigned.map((u) => u.taskId));

// ---------- bounded improvement ----------

export interface ImprovementReport {
  readonly attempts: number;
  readonly accepted: number;
  readonly greedyStats: PlanStats;
  readonly finalStats: PlanStats;
}

/**
 * Deterministic first-improvement local search: try moving one unlocked task to another member (pinning it there)
 * and re-running the greedy for everything else, which also retries unassigned tasks. Accept only strictly better
 * plans by compareStats; at most IMPROVEMENT_LIMITS.maxAttempts trial runs. Locked and completed work never moves.
 */
export function improve(P: Prepared, base: GreedyOutcome, maxAttempts: number = IMPROVEMENT_LIMITS.maxAttempts): { outcome: GreedyOutcome; report: ImprovementReport } {
  maxAttempts = Number.isFinite(maxAttempts) ? Math.max(0, Math.min(Math.floor(maxAttempts), IMPROVEMENT_LIMITS.maxAttempts)) : IMPROVEMENT_LIMITS.maxAttempts;
  let best = base;
  let bestStats = statsOf(P, base.result);
  let pins = new Map<string, string>();
  let attempts = 0;
  let accepted = 0;
  outer: while (attempts < maxAttempts) {
    for (const a of best.result.assignments) {
      if (a.locked) continue;
      for (const m of P.members) {
        if (m.id === a.memberId) continue;
        if (attempts >= maxAttempts) break outer;
        attempts++;
        const trialPins = new Map(pins).set(a.taskId, m.id);
        // Only the winning plan needs per-candidate timestamps and explanations.
        const trial = runGreedy(P, trialPins, false);
        if (trial.result.conflicts.length > best.result.conflicts.length) continue;
        const trialStats = statsOf(P, trial.result);
        if (compareStats(trialStats, bestStats) < 0) {
          best = trial;
          bestStats = trialStats;
          pins = trialPins;
          accepted++;
          continue outer;
        }
      }
    }
    break;
  }
  if (accepted) best = runGreedy(P, pins);
  return { outcome: best, report: { attempts, accepted, greedyStats: statsOf(P, base.result), finalStats: bestStats } };
}
