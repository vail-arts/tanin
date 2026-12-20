/**
 * Maps a workspace snapshot to the engine's PlanRequest contract.
 * Privacy rule: commitments become bare {start, end} blocked intervals; labels and kinds never leave the owner.
 * Only accepted team members are included (pending/declined invitees are not members).
 * Persisted assignments for the project's tasks travel as `currentAssignments` (extension).
 */
import type { Result, ValidationError } from "./result";
import { PlanRequestSchema } from "./schemas";
import { availabilityFor, commitmentsFor } from "./routines";
import { toMs } from "./time";
import type { PlanRequest, WorkspaceSnapshot } from "./types";
import { parseWith } from "./validation";

export function toPlanRequest(ws: WorkspaceSnapshot, teamId: string, nowIso: string): Result<PlanRequest, ValidationError> {
  const team = ws.teams.find((t) => t.id === teamId);
  if (!team) return { ok: false, errors: [{ code: "TEAM_NOT_FOUND", path: "teamId", message: `No team with id ${teamId}` }] };
  if (toMs(nowIso) >= toMs(team.dueAt)) {
    return {
      ok: false,
      errors: [{ code: "HORIZON_ENDED", path: "team.dueAt", message: "The project deadline has already passed" }],
    };
  }
  const horizon = { start: nowIso, end: team.dueAt };
  const hs = toMs(horizon.start);
  const he = toMs(horizon.end);
  const inHorizon = (w: { start: string; end: string }) => toMs(w.end) > toMs(horizon.start) && toMs(w.start) < toMs(horizon.end);
  const byStart = (a: { start: string }, b: { start: string }) => toMs(a.start) - toMs(b.start);

  const projectOf = new Map(ws.tasks.map((t) => [t.id, t]));
  const otherTeamWork = (memberId: string) => {
    const slots = new Map<string, { start: string; end: string }>();
    for (const a of ws.assignments) {
      const t = projectOf.get(a.taskId);
      if (!t || t.projectId === team.projectId || t.status === "done" || a.memberId !== memberId || !inHorizon(a)) continue;
      slots.set(t.id, { start: a.start, end: a.end });
    }
    for (const t of ws.tasks) {
      const lock = t.lockedAssignment;
      if (!lock || t.projectId === team.projectId || t.status === "done" || lock.memberId !== memberId) continue;
      const slot = { start: lock.start, end: new Date(toMs(lock.start) + t.durationMinutes * 60_000).toISOString() };
      if (inHorizon(slot)) slots.set(t.id, slot);
    }
    return [...slots.values()];
  };

  const errors: ValidationError[] = [];
  const members = ws.teamMembers
    .filter((m) => m.teamId === team.id)
    .flatMap((m) => {
      const profile = ws.profiles.find((p) => p.id === m.profileId);
      if (!profile) {
        errors.push({ code: "MEMBER_PROFILE_MISSING", path: "teamMembers", message: `No profile for member ${m.profileId}` });
        return [];
      }
      return [
        {
          id: profile.id,
          role: m.role,
          skills: profile.skills,
          // One-off windows plus weekly routines, expanded for exactly this horizon.
          availableWindows: availabilityFor(ws, profile.id, hs, he).map((w) => ({ start: w.start, end: w.end })),
          blockedWindows: [
            ...commitmentsFor(ws, profile.id, hs, he).filter((c) => c.blocking).map((c) => ({ start: c.start, end: c.end })),
            // Cross-team: time this member already gives to another team's open work is not free here.
            ...otherTeamWork(profile.id),
          ].sort(byStart),
        },
      ];
    });
  if (errors.length > 0) return { ok: false, errors };

  const projectTasks = ws.tasks.filter((t) => t.projectId === team.projectId);
  const projectTaskIds = new Set(projectTasks.map((t) => t.id));
  return parseWith(PlanRequestSchema, {
    projectId: team.projectId,
    revision: team.revision,
    projectDueAt: team.dueAt,
    horizon,
    members,
    tasks: projectTasks,
    // Extension: persisted (manual or applied) assignments, so "before" metrics use the same calculation.
    currentAssignments: ws.assignments.filter((a) => projectTaskIds.has(a.taskId)),
  });
}
