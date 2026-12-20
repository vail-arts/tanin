/**
 * Application-facing workload service: the one place UI components and BOPS read workload from.
 * Workspace snapshot -> PlanRequest (privacy-filtered) -> engine. Pure: nothing here writes state.
 */
import { toPlanRequest } from "@/core/domain/planning";
import type { Result, ValidationError } from "@/core/domain/result";
import { isIsoInstant, toMs } from "@/core/domain/time";
import type { PlanRequest, WorkloadMetric, WorkspaceSnapshot } from "@/core/domain/types";
import type { PlanStats } from "./engine";
import type { Violation } from "./evaluate";
import { evaluateAssignments, validateRequest } from "./index";
import { buildPreview, type PreviewData } from "./preview";

export interface WhatIf {
  /** Members treated as unavailable in this preview only. */
  readonly unavailableMemberIds?: readonly string[];
  /** Earlier project deadline for this preview only; must not be later than the real deadline. */
  readonly projectDueAt?: string;
}

export interface TeamWorkload {
  readonly teamId: string;
  readonly revision: number;
  readonly metrics: readonly WorkloadMetric[];
  readonly stats: PlanStats;
  readonly violations: readonly Violation[];
  readonly overloadedMemberIds: readonly string[];
  /** Open tasks of the project that have no persisted assignment. */
  readonly unassignedTaskIds: readonly string[];
}

export interface TeamPreview extends PreviewData {
  readonly teamId: string;
  /** Contract names from INTEGRATION.md: before metrics and changed task ids. */
  readonly currentMetrics: readonly WorkloadMetric[];
  readonly changedTaskIds: readonly string[];
  readonly scenarioApplied: boolean;
}

const fail = (code: string, path: string, message: string): { ok: false; errors: ValidationError[] } => ({
  ok: false,
  errors: [{ code, path, message }],
});

export function teamWorkload(ws: WorkspaceSnapshot, teamId: string, nowIso: string): Result<TeamWorkload, ValidationError> {
  const req = toPlanRequest(ws, teamId, nowIso);
  if (!req.ok) return req;
  const valid = validateRequest(req.value);
  if (!valid.ok) return valid;
  const ev = evaluateAssignments(valid.value, valid.value.currentAssignments ?? []);
  return {
    ok: true,
    value: {
      teamId,
      revision: valid.value.revision,
      metrics: ev.metrics,
      stats: ev.stats,
      violations: ev.violations,
      overloadedMemberIds: ev.metrics.filter((m) => m.overloadMinutes > 0).map((m) => m.memberId),
      unassignedTaskIds: ev.unassignedTaskIds,
    },
  };
}

export function applyWhatIf(req: PlanRequest, scenario: WhatIf): Result<PlanRequest, ValidationError> {
  let next = req;
  if (scenario.unavailableMemberIds?.length) {
    const out = new Set(scenario.unavailableMemberIds);
    if ([...out].some(id => !req.members.some(m => m.id === id))) return fail("INVALID_SCENARIO", "unavailableMemberIds", "Choose members of this team");
    next = { ...next, members: next.members.filter((m) => !out.has(m.id)) };
  }
  if (scenario.projectDueAt !== undefined) {
    const due = toMs(scenario.projectDueAt);
    if (!isIsoInstant(scenario.projectDueAt)) return fail("INVALID_SCENARIO", "projectDueAt", "The what-if deadline is not a valid time");
    if (due > toMs(req.projectDueAt)) return fail("INVALID_SCENARIO", "projectDueAt", "A what-if deadline can only be earlier than the real deadline");
    if (due <= toMs(req.horizon.start)) return fail("HORIZON_ENDED", "projectDueAt", "The what-if deadline has already passed");
    next = { ...next, projectDueAt: scenario.projectDueAt, horizon: { start: req.horizon.start, end: due < toMs(req.horizon.end) ? scenario.projectDueAt : req.horizon.end } };
  }
  return { ok: true, value: next };
}

export function teamPreview(ws: WorkspaceSnapshot, teamId: string, nowIso: string, scenario: WhatIf = {}): Result<TeamPreview, ValidationError> {
  const req = toPlanRequest(ws, teamId, nowIso);
  if (!req.ok) return req;
  const adjusted = applyWhatIf(req.value, scenario);
  if (!adjusted.ok) return adjusted;
  const preview = buildPreview(adjusted.value);
  if (!preview.ok) return preview;
  return {
    ok: true,
    value: {
      ...preview.value,
      teamId,
      currentMetrics: preview.value.current.metrics,
      changedTaskIds: preview.value.changes.filter((c) => c.kind !== "unchanged" && c.kind !== "still_unassigned").map((c) => c.taskId),
      scenarioApplied: adjusted.value !== req.value,
    },
  };
}

export interface MemberTeamWorkload {
  readonly teamId: string;
  readonly teamName: string;
  readonly metric: WorkloadMetric | null;
  readonly error?: string;
}

/** One member's workload in every team they belong to (for "Am I overloaded?"). */
export function memberWorkload(ws: WorkspaceSnapshot, memberId: string, nowIso: string): MemberTeamWorkload[] {
  return ws.teamMembers
    .filter((m) => m.profileId === memberId)
    .map((m) => ws.teams.find((t) => t.id === m.teamId))
    .filter((t): t is NonNullable<typeof t> => t !== undefined)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => {
      const res = teamWorkload(ws, t.id, nowIso);
      if (!res.ok) return { teamId: t.id, teamName: t.name, metric: null, error: res.errors[0]?.code ?? "UNKNOWN" };
      return { teamId: t.id, teamName: t.name, metric: res.value.metrics.find((x) => x.memberId === memberId) ?? null };
    });
}
