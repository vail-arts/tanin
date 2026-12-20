/**
 * Audits any set of assignments (the persisted manual plan, a naive baseline, or an engine plan) against the
 * same hard constraints and the same workload calculation. Used for "before" metrics and baseline comparison.
 */
import type { Assignment, PlanRequest, WorkloadMetric } from "@/core/domain/types";
import { contains, type Iv, MINUTE_MS, overlaps } from "./intervals";
import { meetsSkills, metricsFor, planStats, type PlanStats, type Prepared } from "./engine";

export type ViolationCode =
  | "UNKNOWN_TASK"
  | "DUPLICATE_ASSIGNMENT"
  | "LOCK_MISMATCH"
  | "NOT_A_MEMBER"
  | "SKILL_GAP"
  | "OUTSIDE_AVAILABILITY"
  | "OVERLAP"
  | "AFTER_DEADLINE"
  | "BEFORE_DEPENDENCY"
  | "DEPENDENCY_UNASSIGNED"
  | "OVER_CAPACITY"
  | "STALE_DURATION"
  | "MISSED_SLOT";

export interface Violation {
  readonly code: ViolationCode;
  readonly taskId?: string;
  readonly memberId?: string;
  readonly message: string;
}

export interface Evaluation {
  readonly assignments: readonly Assignment[];
  readonly metrics: readonly WorkloadMetric[];
  readonly violations: readonly Violation[];
  readonly unassignedTaskIds: readonly string[];
  readonly stats: PlanStats;
}

const ms = (iso: string) => Date.parse(iso);

export function evaluatePrepared(P: Prepared, given: readonly Assignment[]): Evaluation {
  // Locked tasks are part of every plan even if the caller did not list them.
  const byTask = new Map<string, Assignment>();
  const violations: Violation[] = [];
  for (const a of given) {
    if (!P.taskById.has(a.taskId)) {
      violations.push({ code: "UNKNOWN_TASK", taskId: a.taskId, message: "Task does not belong to this project" });
      continue;
    }
    if (byTask.has(a.taskId)) {
      violations.push({ code: "DUPLICATE_ASSIGNMENT", taskId: a.taskId, message: "Task has multiple assignments" });
      continue;
    }
    byTask.set(a.taskId, a);
  }
  for (const t of P.tasks) {
    if (t.lockedAssignment && t.status !== "done") {
      const lock = t.lockedAssignment;
      const existing = byTask.get(t.id);
      if (existing && (existing.memberId !== lock.memberId || ms(existing.start) !== ms(lock.start) || ms(existing.end) !== ms(lock.start) + t.durationMinutes * MINUTE_MS)) {
        violations.push({ code: "LOCK_MISMATCH", taskId: t.id, message: "Assignment disagrees with the fixed time or member" });
      }
      byTask.set(t.id, { taskId: t.id, memberId: lock.memberId, start: lock.start, end: new Date(ms(lock.start) + t.durationMinutes * MINUTE_MS).toISOString(), locked: true, reasonCodes: ["LOCKED"] });
    }
  }
  const assignments = [...byTask.values()].filter((a) => P.taskById.get(a.taskId)?.status !== "done").sort((a, b) => (a.taskId < b.taskId ? -1 : 1));
  const load = new Map<string, number>(P.members.map((m) => [m.id, 0]));
  const placed = new Map<string, { taskId: string; iv: Iv }[]>();

  const missed = new Set<string>();
  for (const a of assignments) {
    const t = P.taskById.get(a.taskId)!;
    const iv: Iv = { s: ms(a.start), e: ms(a.end) };
    // Stale: the slot ended and the work is still open, so nobody is actually doing it.
    if (iv.e <= P.horizon.s) {
      missed.add(t.id);
      violations.push({ code: "MISSED_SLOT", taskId: t.id, memberId: a.memberId, message: `${t.title} was planned for a time that has passed and is still open` });
      continue;
    }
    if (iv.e - iv.s !== t.durationMinutes * MINUTE_MS) {
      violations.push({ code: "STALE_DURATION", taskId: t.id, memberId: a.memberId, message: `${t.title} now takes ${t.durationMinutes} min, but its slot is ${Math.round((iv.e - iv.s) / MINUTE_MS)} min` });
    }
    const m = P.memberById.get(a.memberId);
    if (!m) {
      violations.push({ code: "NOT_A_MEMBER", taskId: t.id, memberId: a.memberId, message: `${t.title} is assigned to someone who is not an accepted member` });
    } else {
      if (!meetsSkills(m, t)) violations.push({ code: "SKILL_GAP", taskId: t.id, memberId: m.id, message: `${t.title} needs skills the assignee does not have` });
      const inHorizon: Iv = { s: Math.max(iv.s, P.horizon.s), e: iv.e };
      if (inHorizon.e > inHorizon.s) {
        if (!contains(P.capacity.get(m.id)!, inHorizon)) violations.push({ code: "OUTSIDE_AVAILABILITY", taskId: t.id, memberId: m.id, message: `${t.title} is scheduled outside the assignee's free project time` });
        load.set(m.id, load.get(m.id)! + Math.round((inHorizon.e - inHorizon.s) / MINUTE_MS));
      }
      for (const other of placed.get(m.id) ?? []) {
        if (overlaps(other.iv, iv)) violations.push({ code: "OVERLAP", taskId: t.id, memberId: m.id, message: `${t.title} overlaps another task for the same person` });
      }
      placed.set(m.id, [...(placed.get(m.id) ?? []), { taskId: t.id, iv }]);
    }
    if (iv.e > Math.min(ms(t.dueAt), P.horizon.e)) violations.push({ code: "AFTER_DEADLINE", taskId: t.id, memberId: a.memberId, message: `${t.title} finishes after its deadline` });
    for (const d of t.dependencyIds) {
      const pred = P.taskById.get(d)!;
      const predEnd = pred.status === "done" ? (pred.completedAt ? ms(pred.completedAt) : Number.NEGATIVE_INFINITY) : byTask.get(d) && ms(byTask.get(d)!.end) > P.horizon.s ? ms(byTask.get(d)!.end) : undefined;
      if (predEnd === undefined) violations.push({ code: "DEPENDENCY_UNASSIGNED", taskId: t.id, message: `${t.title} depends on ${pred.title}, which has no owner` });
      else if (predEnd > iv.s) violations.push({ code: "BEFORE_DEPENDENCY", taskId: t.id, message: `${t.title} starts before ${pred.title} finishes` });
    }
  }
  const metrics = metricsFor(P, load);
  for (const m of metrics) {
    if (m.overloadMinutes > 0) violations.push({ code: "OVER_CAPACITY", memberId: m.memberId, message: `Assigned ${m.overloadMinutes} min more than the free project time` });
  }
  const unassignedTaskIds = P.tasks.filter((t) => t.status !== "done" && (!byTask.has(t.id) || missed.has(t.id))).map((t) => t.id);
  const live = assignments.filter((a) => !missed.has(a.taskId));
  return { assignments: live, metrics, violations, unassignedTaskIds, stats: planStats(P, metrics, live, unassignedTaskIds) };
}

/** Naive round-robin baseline: tasks by id, members by id in turn, each placed back to back from the member's
 *  first available time. Ignores skills, deadlines, dependencies and blocked time on purpose. Never call it feasible. */
export function naiveRoundRobinPrepared(P: Prepared): Assignment[] {
  const todo = P.tasks.filter((t) => t.status !== "done" && !t.lockedAssignment);
  if (P.members.length === 0) return [];
  const cursor = new Map(
    P.members.map((m) => {
      const first = m.availableWindows.map((w) => ms(w.start)).sort((a, b) => a - b)[0];
      return [m.id, Math.max(P.horizon.s, first ?? P.horizon.s)];
    }),
  );
  return todo.map((t, i) => {
    const m = P.members[i % P.members.length]!;
    const s = cursor.get(m.id)!;
    const e = s + t.durationMinutes * MINUTE_MS;
    cursor.set(m.id, e);
    return { taskId: t.id, memberId: m.id, start: new Date(s).toISOString(), end: new Date(e).toISOString(), locked: false, reasonCodes: ["ROUND_ROBIN"] };
  });
}

export type { PlanRequest };
