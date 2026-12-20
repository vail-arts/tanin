/**
 * Preview = current persisted plan versus a freshly calculated plan on identical inputs, with a change list.
 * Pure simulation: nothing is written. Applying is a separate, revision-checked adapter call.
 */
import type { Result, ValidationError } from "@/core/domain/result";
import type { Assignment, PlanResult } from "@/core/domain/types";
import { type Diagnostics, improve, type ImprovementReport, planStats, type PlanStats, prepare, runGreedy } from "./engine";
import { type Evaluation, evaluatePrepared } from "./evaluate";
import { validateRequest } from "./validate";

export interface PlanChange {
  readonly taskId: string;
  readonly kind: "unchanged" | "moved" | "reassigned" | "added" | "removed" | "still_unassigned";
  readonly from: Pick<Assignment, "memberId" | "start" | "end"> | null;
  readonly to: Pick<Assignment, "memberId" | "start" | "end"> | null;
}

export interface PreviewData {
  readonly requestRevision: number;
  readonly current: Evaluation;
  readonly result: PlanResult;
  readonly proposedStats: PlanStats;
  readonly changes: readonly PlanChange[];
  readonly diagnostics: Diagnostics;
  readonly improvement: ImprovementReport;
  /** True when the plan leaves tasks unassigned: applying needs explicit acknowledgement. */
  readonly requiresAcknowledgement: boolean;
}

const pick = (a: Assignment | undefined) => (a ? { memberId: a.memberId, start: a.start, end: a.end } : null);

export function buildPreview(input: unknown): Result<PreviewData, ValidationError> {
  const valid = validateRequest(input);
  if (!valid.ok) return valid;
  const P = prepare(valid.value);
  const current = evaluatePrepared(P, valid.value.currentAssignments ?? []);
  const { outcome, report } = improve(P, runGreedy(P));
  const result = outcome.result;
  const now = new Map(current.assignments.map((a) => [a.taskId, a]));
  const next = new Map(result.assignments.map((a) => [a.taskId, a]));
  const changes: PlanChange[] = P.tasks
    .filter((t) => t.status !== "done")
    .map((t) => {
      const from = now.get(t.id);
      const to = next.get(t.id);
      const kind: PlanChange["kind"] = !from && !to ? "still_unassigned" : !from ? "added" : !to ? "removed" : from.memberId !== to.memberId ? "reassigned" : from.start !== to.start || from.end !== to.end ? "moved" : "unchanged";
      return { taskId: t.id, kind, from: pick(from), to: pick(to) };
    });
  return {
    ok: true,
    value: {
      requestRevision: valid.value.revision,
      current,
      result,
      proposedStats: planStats(P, result.metrics, result.assignments, result.unassigned.map((u) => u.taskId)),
      changes,
      diagnostics: outcome.diagnostics,
      improvement: report,
      requiresAcknowledgement: result.unassigned.length > 0,
    },
  };
}
