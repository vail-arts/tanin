/**
 * Workload engine public API (docs/WORKLOAD_ENGINE.md, docs/INTEGRATION.md "Module API").
 * Pure module: no browser, database or animation imports. Same inputs always give the same output.
 */
import type { Result, ValidationError } from "@/core/domain/result";
import type { Assignment, PlanRequest, PlanResult, WorkloadMetric } from "@/core/domain/types";
import { type Diagnostics, improve, type ImprovementReport, prepare, runGreedy } from "./engine";
import { type Evaluation, evaluatePrepared, naiveRoundRobinPrepared } from "./evaluate";
import { validateRequest } from "./validate";

export { ALGORITHM_VERSION, IMPROVEMENT_LIMITS, SCORE_WEIGHTS, compareStats, type CandidateDiagnostic, type Diagnostics, type PlanStats, type UnassignedReason } from "./engine";
export { type Evaluation, type Violation, type ViolationCode } from "./evaluate";
export { explainAssignment, explainUnassigned, REASON_TEXT, type NameLookup } from "./explain";
export { buildPreview, type PlanChange, type PreviewData } from "./preview";
export { validateRequest };

export const ENGINE_STATUS = { implemented: true, improvement: "bounded-local-search" } as const;

export const UNASSIGNED_REASON_CODES = [
  "NO_ELIGIBLE_MEMBER",
  "SKILL_GAP",
  "NO_CONTIGUOUS_SLOT",
  "DEADLINE_CONFLICT",
  "BLOCKED_DEPENDENCY",
  "LOCK_CONFLICT",
  "NO_CAPACITY",
] as const;

export interface PlanOptions {
  /** Run the bounded improvement pass after the greedy (default true). */
  readonly improve?: boolean;
  readonly maxAttempts?: number;
}

export interface DetailedPlan {
  readonly result: PlanResult;
  readonly diagnostics: Diagnostics;
  readonly improvement: ImprovementReport | null;
}

export function calculatePlanDetailed(input: unknown, options: PlanOptions = {}): Result<DetailedPlan, ValidationError> {
  const valid = validateRequest(input);
  if (!valid.ok) return valid;
  const P = prepare(valid.value);
  const greedy = runGreedy(P);
  if (options.improve === false) return { ok: true, value: { result: greedy.result, diagnostics: greedy.diagnostics, improvement: null } };
  const { outcome, report } = improve(P, greedy, options.maxAttempts);
  return { ok: true, value: { result: outcome.result, diagnostics: outcome.diagnostics, improvement: report } };
}

export function calculatePlan(input: unknown, options: PlanOptions = {}): Result<PlanResult, ValidationError> {
  const res = calculatePlanDetailed(input, options);
  return res.ok ? { ok: true, value: res.value.result } : res;
}

/** Current workload: the request's persisted assignments plus locks, measured with the engine's calculation. */
export function computeWorkload(input: unknown): Result<readonly WorkloadMetric[], ValidationError> {
  const valid = validateRequest(input);
  if (!valid.ok) return valid;
  return { ok: true, value: evaluatePrepared(prepare(valid.value), valid.value.currentAssignments ?? []).metrics };
}

/** Audit any assignment set against the request. The request must already be valid. */
export function evaluateAssignments(req: PlanRequest, assignments: readonly Assignment[]): Evaluation {
  return evaluatePrepared(prepare(req), assignments);
}

export function naiveRoundRobin(req: PlanRequest): Assignment[] {
  return naiveRoundRobinPrepared(prepare(req));
}
