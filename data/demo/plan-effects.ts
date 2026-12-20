/**
 * Side effects of planning-relevant writes in the demo workspace:
 * - which teams a change touches (their revision must bump so stale previews cannot be applied),
 * - overload detection on the committed result, written as deduplicated in-app notifications.
 * Pure functions over snapshots; the adapter validates and commits the result in one step.
 */
import type { CollectionKey, Notification, WorkspaceSnapshot } from "@/core/domain/types";
import { teamWorkload } from "@/core/workload/app";

/** Collections that feed toPlanRequest. Notes, events, notifications etc. never change a plan's inputs. */
const PLANNING_COLLECTIONS = new Set<CollectionKey>(["tasks", "availability", "commitments", "routines", "profiles", "teamMembers", "teams"]);

function teamsOfProfile(ws: WorkspaceSnapshot, profileId: unknown): string[] {
  return ws.teamMembers.filter((m) => m.profileId === profileId).map((m) => m.teamId);
}

/** Team ids whose planning inputs a record (before and/or after a write) belongs to. */
export function affectedTeams(ws: WorkspaceSnapshot, collection: CollectionKey, records: readonly Record<string, unknown>[]): string[] {
  if (!PLANNING_COLLECTIONS.has(collection)) return [];
  const ids = new Set<string>();
  for (const r of records) {
    switch (collection) {
      case "tasks":
        ws.teams.filter((t) => t.projectId === r.projectId).forEach((t) => ids.add(t.id));
        break;
      case "availability":
        teamsOfProfile(ws, r.memberId).forEach((id) => ids.add(id));
        break;
      case "commitments":
      case "routines":
        teamsOfProfile(ws, r.ownerId).forEach((id) => ids.add(id));
        break;
      case "profiles":
        teamsOfProfile(ws, r.id).forEach((id) => ids.add(id));
        break;
      case "teamMembers":
        if (typeof r.teamId === "string") ids.add(r.teamId);
        break;
      case "teams":
        if (typeof r.id === "string") ids.add(r.id);
        break;
    }
  }
  return [...ids].sort();
}

/** Increment each listed team's revision by one relative to `base` (the snapshot before the write). */
export function bumpRevisions(next: WorkspaceSnapshot, base: WorkspaceSnapshot, teamIds: readonly string[]): WorkspaceSnapshot {
  if (teamIds.length === 0) return next;
  const set = new Set(teamIds);
  return {
    ...next,
    teams: next.teams.map((t) => {
      if (!set.has(t.id)) return t;
      const old = base.teams.find((b) => b.id === t.id);
      return old ? { ...t, revision: old.revision + 1 } : t;
    }),
  };
}

export function overloadedMembers(ws: WorkspaceSnapshot, teamId: string, nowIso: string): string[] {
  const res = teamWorkload(ws, teamId, nowIso);
  return res.ok ? [...res.value.overloadedMemberIds].sort() : [];
}

export interface OverloadEvent {
  readonly teamId: string;
  readonly revision: number;
  readonly memberIds: readonly string[];
}

/**
 * Compare overload before and after a write. A notification is written only when a team becomes overloaded
 * or the set of overloaded members changes, so an unchanged overload never repeats. The event key includes
 * the revision, and (recipientId, eventKey) is unique, so a retried commit cannot duplicate it.
 */
export function detectOverloads(
  before: WorkspaceSnapshot,
  after: WorkspaceSnapshot,
  teamIds: readonly string[],
  nowIso: string,
): { snapshot: WorkspaceSnapshot; events: OverloadEvent[] } {
  const events: OverloadEvent[] = [];
  const added: Notification[] = [];
  for (const teamId of teamIds) {
    const team = after.teams.find((t) => t.id === teamId);
    if (!team) continue;
    const was = overloadedMembers(before, teamId, nowIso);
    const now = overloadedMembers(after, teamId, nowIso);
    if (now.length === 0 || now.join("|") === was.join("|")) continue;
    events.push({ teamId, revision: team.revision, memberIds: now });
    const recipientIsMember = after.teamMembers.some((m) => m.teamId === teamId && m.profileId === after.currentUserId);
    const eventKey = `overload_detected:${teamId}:r${team.revision}`;
    if (!recipientIsMember || after.notifications.some((n) => n.recipientId === after.currentUserId && n.eventKey === eventKey)) continue;
    const names = now.map((id) => after.profiles.find((p) => p.id === id)?.displayName ?? "A member");
    added.push({
      id: `ntf-overload-${teamId}-r${team.revision}`,
      recipientId: after.currentUserId,
      eventType: "overload_detected",
      eventKey,
      entityId: teamId,
      message: `${team.name}: ${names.join(", ")} ${names.length === 1 ? "has" : "have"} more work than available time. Preview a rebalance.`.slice(0, 300),
      createdAt: nowIso,
    });
  }
  return { snapshot: added.length ? { ...after, notifications: [...after.notifications, ...added] } : after, events };
}
