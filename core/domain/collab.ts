/**
 * Collaboration reads. Every reader checks membership for the current user, so a view can never show a chat,
 * note or idea the user is not part of, even though the demo keeps every sample record in one browser store.
 * Live mode repeats these rules in row-level security (supabase/migrations/0002_collaboration.sql).
 */
import type { DirectThread, Idea, Message, MessageScope, Profile, TeamNote, WorkspaceSnapshot } from "./types";

const ms = (iso: string) => Date.parse(iso);

export const isTeamMember = (ws: WorkspaceSnapshot, teamId: string, profileId: string = ws.currentUserId) =>
  ws.teamMembers.some((m) => m.teamId === teamId && m.profileId === profileId);

export function teamOfTask(ws: WorkspaceSnapshot, taskId: string) {
  const task = ws.tasks.find((t) => t.id === taskId);
  return task ? ws.teams.find((t) => t.projectId === task.projectId) : undefined;
}

/** Can the current user read (and post in) this conversation? */
export function canUseScope(ws: WorkspaceSnapshot, scope: MessageScope, scopeId: string, profileId: string = ws.currentUserId): boolean {
  if (scope === "team") return isTeamMember(ws, scopeId, profileId);
  if (scope === "task") {
    const team = teamOfTask(ws, scopeId);
    return Boolean(team && isTeamMember(ws, team.id, profileId));
  }
  const thread = ws.directThreads.find((t) => t.id === scopeId);
  return Boolean(thread && thread.memberIds.includes(profileId));
}

/** Messages of one conversation, oldest first; empty when the user is not part of it. */
export function messagesIn(ws: WorkspaceSnapshot, scope: MessageScope, scopeId: string): Message[] {
  if (!canUseScope(ws, scope, scopeId)) return [];
  return ws.messages.filter((m) => m.scope === scope && m.scopeId === scopeId).sort((a, b) => ms(a.createdAt) - ms(b.createdAt) || a.id.localeCompare(b.id));
}

/** People the user may start a direct conversation with: anyone sharing a team or a classroom. */
export function canMessage(ws: WorkspaceSnapshot, profileId: string, me: string = ws.currentUserId): boolean {
  if (profileId === me || !ws.profiles.some((p) => p.id === profileId)) return false;
  const myTeams = new Set(ws.teamMembers.filter((m) => m.profileId === me).map((m) => m.teamId));
  if (ws.teamMembers.some((m) => m.profileId === profileId && myTeams.has(m.teamId))) return true;
  const myClasses = new Set(ws.classroomMembers.filter((m) => m.profileId === me).map((m) => m.classroomId));
  return ws.classroomMembers.some((m) => m.profileId === profileId && myClasses.has(m.classroomId));
}

/** One thread per pair of people, whoever starts it. */
export function threadIdFor(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `dm-${x}-${y}`;
}

export interface ThreadSummary {
  readonly thread: DirectThread;
  readonly other: Profile | undefined;
  readonly last: Message | undefined;
  readonly unread: number;
}

/** The user's direct threads, most recent activity first, with unread counts. */
export function directThreadsFor(ws: WorkspaceSnapshot): ThreadSummary[] {
  const me = ws.currentUserId;
  return ws.directThreads
    .filter((t) => t.memberIds.includes(me))
    .map((thread) => {
      const msgs = messagesIn(ws, "direct", thread.id);
      const seen = thread.readAt[me];
      const unread = msgs.filter((m) => m.authorId !== me && !m.deletedAt && (!seen || ms(m.createdAt) > ms(seen))).length;
      const otherId = thread.memberIds.find((id) => id !== me);
      return { thread, other: ws.profiles.find((p) => p.id === otherId), last: msgs.at(-1), unread };
    })
    .sort((a, b) => ms(b.last?.createdAt ?? b.thread.createdAt) - ms(a.last?.createdAt ?? a.thread.createdAt));
}

export const unreadDirectCount = (ws: WorkspaceSnapshot) => directThreadsFor(ws).reduce((n, t) => n + t.unread, 0);

export function teamNotesFor(ws: WorkspaceSnapshot, teamId: string): TeamNote[] {
  if (!isTeamMember(ws, teamId)) return [];
  return ws.teamNotes.filter((n) => n.teamId === teamId).sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt));
}

const IDEA_ORDER = { adopted: 0, open: 1, parked: 2 } as const;

export function ideasFor(ws: WorkspaceSnapshot, teamId: string): Idea[] {
  if (!isTeamMember(ws, teamId)) return [];
  return ws.ideas
    .filter((i) => i.teamId === teamId)
    .sort((a, b) => IDEA_ORDER[a.status] - IDEA_ORDER[b.status] || b.votes.length - a.votes.length || ms(b.createdAt) - ms(a.createdAt));
}

/** Comment counts per task, for the task list. */
export function commentCounts(ws: WorkspaceSnapshot, teamId: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (!isTeamMember(ws, teamId)) return counts;
  for (const m of ws.messages) if (m.scope === "task" && !m.deletedAt) counts.set(m.scopeId, (counts.get(m.scopeId) ?? 0) + 1);
  return counts;
}
