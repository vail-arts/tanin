/**
 * Read-only view selectors over a workspace snapshot. Pure functions, no fabricated values:
 * everything shown is derived from stored records. Private commitments are only ever selected
 * for their owner (the current student).
 */
import { effectiveInvitationStatus } from "./invitations";
import { commitmentsFor } from "./routines";
import { getZonedParts, isSameLocalDay, localDayStartMs, toMs } from "./time";

const DAY_MS = 24 * 60 * 60 * 1000;
import type {
  Assignment,
  Invitation,
  InvitationStatus,
  Profile,
  Task,
  Team,
  TeamMember,
  WorkspaceSnapshot,
} from "./types";

export type Category = "academic" | "project" | "competition" | "personal";
export const CATEGORIES: readonly Category[] = ["academic", "project", "competition", "personal"];

export interface TimelineItem {
  readonly id: string;
  readonly kind: "personal_task" | "project_task" | "project_work" | "commitment" | "exam" | "announcement" | "team_deadline" | "opportunity" | "event";
  readonly title: string;
  readonly at: string;
  readonly end?: string;
  readonly category: Category;
  /** Date not yet confirmed (student-submitted or tentative). Never blocks time. */
  readonly tentative: boolean;
  /** Source not verified (saved opportunities). Distinct from a tentative date. */
  readonly unverified?: boolean;
  /** The date was changed after it was first announced (exam, announcement or event). */
  readonly changed?: boolean;
  readonly target: { readonly type: "task" | "personalTask" | "team" | "exam" | "announcement" | "opportunity" | "event" | "commitment"; readonly id: string };
}

const byTime = (a: TimelineItem, b: TimelineItem) => toMs(a.at) - toMs(b.at) || a.id.localeCompare(b.id);

export function myTeams(ws: WorkspaceSnapshot): readonly Team[] {
  const ids = new Set(ws.teamMembers.filter((m) => m.profileId === ws.currentUserId).map((m) => m.teamId));
  return ws.teams.filter((t) => ids.has(t.id));
}

function myProjectIds(ws: WorkspaceSnapshot): Set<string> {
  return new Set(myTeams(ws).map((t) => t.projectId));
}

/** Everything dated that belongs to the current student, before day filtering. */
/** Weekly routines are expanded only for the range a view asks for (default: a month back, three months ahead). */
function myTimeline(ws: WorkspaceSnapshot, range?: { fromMs: number; toMs: number }): TimelineItem[] {
  const me = ws.currentUserId;
  const projects = myProjectIds(ws);
  const myExams = ws.exams.filter((e) => e.ownerId === me && e.status !== "cancelled");
  const examSources = new Set(myExams.map((e) => e.sourceAnnouncementId).filter(Boolean));
  const myClassrooms = new Set(ws.classroomMembers.filter((m) => m.profileId === me).map((m) => m.classroomId));
  const items: TimelineItem[] = [];

  for (const e of myExams) {
    if (!e.dueAt) continue; // an unknown date stays unknown
    items.push({ id: e.id, kind: "exam", title: e.title, at: e.dueAt, category: "academic", tentative: e.verification === "tentative", ...(e.status === "changed" ? { changed: true } : {}), target: { type: "exam", id: e.id } });
  }
  const anchor = Date.parse(ws.seededAt);
  const span = range ?? { fromMs: Math.min(Date.now(), anchor) - 31 * DAY_MS, toMs: Math.max(Date.now(), anchor) + 92 * DAY_MS };
  for (const c of [...ws.commitments, ...commitmentsFor({ ...ws, commitments: [] }, me, span.fromMs, span.toMs)]) {
    if (c.ownerId !== me) continue;
    if (c.sourceAnnouncementId && examSources.has(c.sourceAnnouncementId)) continue; // shown as the exam
    const category: Category = c.kind === "personal" ? "personal" : c.kind === "other_project" ? "project" : "academic";
    items.push({ id: c.id, kind: "commitment", title: c.label, at: c.start, end: c.end, category, tentative: false, target: { type: "commitment", id: c.id } });
  }
  for (const a of ws.announcements) {
    if (!a.eventAt || a.status === "cancelled" || !myClassrooms.has(a.classroomId) || examSources.has(a.id)) continue;
    const category: Category = a.kind === "hackathon" ? "competition" : a.kind === "project" ? "project" : "academic";
    items.push({ id: a.id, kind: "announcement", title: a.title, at: a.eventAt, category, tentative: a.verification === "student_submitted", ...(a.status === "changed" ? { changed: true } : {}), target: { type: "announcement", id: a.id } });
  }
  for (const t of myTeams(ws)) {
    items.push({ id: `deadline-${t.id}`, kind: "team_deadline", title: `${t.name} due`, at: t.dueAt, category: "project", tentative: false, target: { type: "team", id: t.id } });
  }
  for (const t of ws.tasks) {
    if (!projects.has(t.projectId) || t.status === "done") continue;
    items.push({ id: t.id, kind: "project_task", title: t.title, at: t.dueAt, category: "project", tentative: false, target: { type: "task", id: t.id } });
  }
  for (const t of ws.personalTasks) {
    if (t.ownerId !== me || t.status === "done" || !t.dueAt) continue;
    items.push({ id: t.id, kind: "personal_task", title: t.title, at: t.dueAt, category: "personal", tentative: false, target: { type: "personalTask", id: t.id } });
  }
  for (const o of ws.opportunities) {
    if (o.ownerId !== me || !o.registrationDeadline) continue;
    items.push({ id: o.id, kind: "opportunity", title: `${o.title}: registration closes`, at: o.registrationDeadline, category: "competition", tentative: false, unverified: o.verification === "unverified", target: { type: "opportunity", id: o.id } });
  }
  for (const e of ws.events) {
    if (e.ownerId !== me || e.status === "cancelled") continue;
    items.push({ id: e.id, kind: "event", title: e.title, at: e.start, ...(e.end ? { end: e.end } : {}), category: e.category, tentative: e.verification === "tentative", ...(e.status === "changed" ? { changed: true } : {}), target: { type: "event", id: e.id } });
  }
  return items;
}

/** Today's plan: the student's open items due today, own commitments today and own project work today. */
export function todayItems(ws: WorkspaceSnapshot, nowMs: number): readonly TimelineItem[] {
  const tz = ws.timeZone;
  const me = ws.currentUserId;
  const today = (iso: string) => isSameLocalDay(toMs(iso), nowMs, tz);
  const items: TimelineItem[] = [];
  for (const t of ws.personalTasks) {
    if (t.ownerId === me && t.status !== "done" && t.dueAt && today(t.dueAt)) {
      items.push({ id: t.id, kind: "personal_task", title: t.title, at: t.dueAt, category: "personal", tentative: false, target: { type: "personalTask", id: t.id } });
    }
  }
  for (const c of commitmentsFor(ws, me, localDayStartMs(nowMs, tz), localDayStartMs(nowMs, tz, 1))) {
    if (today(c.start)) {
      items.push({ id: c.id, kind: "commitment", title: c.label, at: c.start, end: c.end, category: c.kind === "personal" ? "personal" : "academic", tentative: false, target: { type: "commitment", id: c.id } });
    }
  }
  for (const a of ws.assignments) {
    const task = ws.tasks.find((t) => t.id === a.taskId);
    if (a.memberId === me && task && task.status !== "done" && today(a.start)) {
      items.push({ id: task.id, kind: "project_work", title: task.title, at: a.start, end: a.end, category: "project", tentative: false, target: { type: "task", id: task.id } });
    }
  }
  return items.sort(byTime);
}

/** Earliest open, dated item at or after now (tasks, exams, team deadlines, personal tasks). */
export function nextDeadline(ws: WorkspaceSnapshot, nowMs: number): TimelineItem | null {
  const candidates = myTimeline(ws).filter(
    (i) => i.kind !== "commitment" && i.kind !== "announcement" && i.kind !== "event" && toMs(i.at) >= nowMs,
  );
  return candidates.sort(byTime)[0] ?? null;
}

export interface AgendaDay {
  readonly dateKey: string; // YYYY-MM-DD in the workspace zone
  readonly at: string; // first item's instant, for display
  readonly items: readonly TimelineItem[];
}

/** Items from the start of the local day containing fromMs, for `days` local days, grouped by day. */
export function agenda(ws: WorkspaceSnapshot, fromMs: number, days: number, categories: readonly Category[] = CATEGORIES): readonly AgendaDay[] {
  const tz = ws.timeZone;
  const key = (ms: number) => {
    const p = getZonedParts(ms, tz);
    return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  };
  const firstKey = key(fromMs);
  const lastKey = key(fromMs + (days - 1) * 24 * 60 * 60 * 1000);
  const groups = new Map<string, TimelineItem[]>();
  for (const item of myTimeline(ws, { fromMs: fromMs - DAY_MS, toMs: fromMs + (days + 1) * DAY_MS }).filter((i) => categories.includes(i.category)).sort(byTime)) {
    const k = key(toMs(item.at));
    if (k < firstKey || k > lastKey) continue;
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dateKey, items]) => ({ dateKey, at: items[0]!.at, items }));
}

export interface TeamOverview {
  readonly team: Team;
  readonly members: readonly { readonly membership: TeamMember; readonly profile: Profile }[];
  readonly invitations: readonly (Invitation & { readonly effectiveStatus: InvitationStatus; readonly recipient: Profile | null })[];
  readonly tasks: readonly { readonly task: Task; readonly assignment: Assignment | null; readonly owner: Profile | null }[];
}

export function teamOverview(ws: WorkspaceSnapshot, teamId: string, nowMs: number): TeamOverview | null {
  const team = ws.teams.find((t) => t.id === teamId);
  if (!team) return null;
  const profile = (id: string) => ws.profiles.find((p) => p.id === id) ?? null;
  return {
    team,
    members: ws.teamMembers
      .filter((m) => m.teamId === team.id)
      .flatMap((m) => {
        const p = profile(m.profileId);
        return p ? [{ membership: m, profile: p }] : [];
      }),
    invitations: ws.invitations
      .filter((i) => i.teamId === team.id)
      .map((i) => ({ ...i, effectiveStatus: effectiveInvitationStatus(i, nowMs), recipient: profile(i.recipientId) })),
    tasks: ws.tasks
      .filter((t) => t.projectId === team.projectId)
      .map((task) => {
        const assignment = ws.assignments.find((a) => a.taskId === task.id) ?? null;
        return { task, assignment, owner: assignment ? profile(assignment.memberId) : null };
      }),
  };
}

export function chapterProgress(ws: WorkspaceSnapshot, subjectId: string) {
  const chapters = ws.chapters.filter((c) => c.subjectId === subjectId);
  return {
    done: chapters.filter((c) => c.status === "done").length,
    total: chapters.length,
    remaining: chapters.filter((c) => c.status !== "done").map((c) => c.title),
  };
}
