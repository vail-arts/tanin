/**
 * Who may write which record through the generic create/update calls. The acting user comes from the workspace,
 * never from the caller. Live mode repeats these rules in row-level security (supabase/migrations).
 * Records that only change through a service (teams, memberships, invitations, announcements, assignments) are
 * refused here: their own adapter methods check roles.
 */
import type { CollectionKey, MessageScope, WorkspaceSnapshot } from "@/core/domain/types";
import { canMessage, canUseScope, isTeamMember } from "./collab";

type Rec = Record<string, unknown> & { id: string };

export function teamRoleFor(ws: WorkspaceSnapshot, teamId: string, profileId: string = ws.currentUserId) {
  return ws.teamMembers.find((m) => m.teamId === teamId && m.profileId === profileId)?.role;
}

export function canPlanTeam(ws: WorkspaceSnapshot, teamId: string): boolean {
  const role = teamRoleFor(ws, teamId);
  return role === "owner" || role === "manager";
}

const changedKeys = (before: Rec, after: Rec) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));

/** null when allowed, otherwise the reason shown to the user. */
export function writeRefusal(ws: WorkspaceSnapshot, collection: CollectionKey, before: Rec | null, after: Rec): string | null {
  const me = ws.currentUserId;
  const owned = (r: Rec | null) => r === null || r.ownerId === me;
  switch (collection) {
    case "profiles":
      return after.id === me && (before === null || before.id === me) ? null : "You can only edit your own profile.";
    case "availability":
      return after.memberId === me && (before === null || before.memberId === me) ? null : "You can only change your own free time.";
    case "chapters": {
      const mine = (r: Rec | null) => r === null || ws.subjects.some((s) => s.id === r.subjectId && s.ownerId === me);
      return mine(before) && mine(after) ? null : "You can only change chapters of your own subjects.";
    }
    case "opportunities":
      if (!owned(before) || !owned(after)) return "You can only change your own saved opportunities.";
      return after.verification === "verified" && before?.verification !== "verified" ? "Only an organiser source can mark an opportunity as verified." : null;
    case "subjects":
    case "exams":
    case "personalTasks":
    case "commitments":
    case "routines":
    case "events":
    case "notes":
    case "timers":
    case "reminders":
      return owned(before) && owned(after) ? null : "You can only change your own records.";
    case "notifications": {
      if (!before || before.recipientId !== me) return "You can only change your own notifications.";
      return changedKeys(before, after).every((k) => k === "readAt") ? null : "Only the read state of a notification can change.";
    }
    case "tasks": {
      const teamOf = (r: Rec) => ws.teams.find((t) => t.projectId === r.projectId);
      const team = teamOf(after);
      const beforeTeam = before ? teamOf(before) : team;
      if (!team || !beforeTeam || team.id !== beforeTeam.id) return "A task stays in its own team.";
      const lock = after.lockedAssignment as { memberId: string; start: string } | undefined;
      const old = before?.lockedAssignment as typeof lock;
      if (lock?.memberId !== old?.memberId || lock?.start !== old?.start) return "Use the assignment controls to change a lock.";
      if (canPlanTeam(ws, team.id)) return null;
      // An assignee may mark their own task done or reopen it, nothing else.
      const assignedToMe = before !== null && ws.assignments.some((a) => a.taskId === before.id && a.memberId === me);
      if (isTeamMember(ws, team.id) && assignedToMe && changedKeys(before, after).every((k) => k === "status" || k === "completedAt")) return null;
      return teamRoleFor(ws, team.id) ? "Only the team owner or a manager can change this task." : "Only members of this team can change its tasks.";
    }
    case "teams":
      if (before && (before.projectId !== after.projectId || before.classroomId !== after.classroomId || before.scope !== after.scope)) return "A team keeps its project and classroom.";
      return before && canPlanTeam(ws, before.id) ? null : "Only the team owner or a manager can change the team.";
    case "messages": {
      if (after.authorId !== me) return "You can only post as yourself.";
      if (!canUseScope(ws, after.scope as MessageScope, String(after.scopeId))) {
        return after.scope === "direct" ? "Only the two people in a conversation can write in it." : "Only members of this team can post here.";
      }
      if (after.scope === "direct") {
        const other = ws.directThreads.find(t => t.id === after.scopeId)?.memberIds.find(id => id !== me);
        if (!after.deletedAt && (!other || !canMessage(ws, other))) return "You no longer share a team or classroom.";
      }
      if (before?.deletedAt) return "A removed message cannot be restored.";
      if (!before) return after.deletedAt ? "A new message cannot start removed." : null;
      if (before.authorId !== me) return "You can only change your own messages.";
      return changedKeys(before, after).every((k) => k === "body" || k === "editedAt" || k === "deletedAt") ? null : "Only the text of a message can change.";
    }
    case "directThreads": {
      const ids = after.memberIds as string[];
      if (!ids.includes(me)) return "You can only open conversations you are part of.";
      if (!before) {
        const other = ids.find((id) => id !== me)!;
        if (Object.keys(after.readAt as object).some(id => id !== me)) return "You can only mark your own side as read.";
        if (ws.directThreads.some(t => t.memberIds.includes(me) && t.memberIds.includes(other))) return "This conversation already exists.";
        return canMessage(ws, other) ? null : "You can message people who share a team or class with you.";
      }
      const keys = changedKeys(before, after);
      if (!keys.every((k) => k === "readAt")) return "Only the read state of a conversation can change.";
      const was = before.readAt as Record<string, string>;
      const now = after.readAt as Record<string, string>;
      const touched = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => was[k] !== now[k]);
      return touched.every((k) => k === me) ? null : "You can only mark your own side as read.";
    }
    case "teamNotes": {
      if (!isTeamMember(ws, String(after.teamId)) || (before && before.teamId !== after.teamId)) return "Only members of this team can edit its notes.";
      if (after.updatedById !== me) return "Edits are recorded under your own name.";
      if (!before && after.createdById !== me) return "Edits are recorded under your own name.";
      if (before && (before.createdById !== after.createdById || before.createdAt !== after.createdAt)) return "A note keeps its original author.";
      return null;
    }
    case "ideas": {
      const teamId = String(after.teamId);
      if (!isTeamMember(ws, teamId) || (before && before.teamId !== after.teamId)) return "Only members of this team can share or vote on ideas.";
      const votes = (r: Rec) => r.votes as string[];
      if (!before) {
        if (after.authorId !== me) return "You can only share ideas as yourself.";
        if (after.status !== "open") return "New ideas start open.";
        return votes(after).every((v) => v === me) ? null : "You can only vote for yourself.";
      }
      const keys = changedKeys(before, after);
      if (keys.includes("authorId") || keys.includes("createdAt")) return "An idea keeps its author.";
      if (keys.includes("votes")) {
        const a = new Set(votes(before));
        const b = new Set(votes(after));
        const diff = [...a].filter((v) => !b.has(v)).concat([...b].filter((v) => !a.has(v)));
        if (!diff.every((v) => v === me)) return "You can only vote for yourself.";
      }
      if (keys.includes("status") && !canPlanTeam(ws, teamId)) return "Only the team owner or a manager can adopt or park an idea.";
      if ((keys.includes("title") || keys.includes("detail")) && before.authorId !== me && !canPlanTeam(ws, teamId)) return "Only the author can reword an idea.";
      return null;
    }
    default:
      return "This record changes through its own action, not a direct edit.";
  }
}
