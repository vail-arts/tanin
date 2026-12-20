/**
 * Demo domain services: invitations, team creation, classroom announcements and due-event delivery.
 * Each function takes the current snapshot and returns the next snapshot (or a structured error); the adapter
 * validates the whole snapshot before committing. Authority checks use the acting user stored in the snapshot,
 * never a role passed by the caller. Live mode must repeat these checks on the server (docs/BACKEND_SPEC.md).
 */
import { canMessage } from "@/core/domain/collab";
import { INVITATION_TTL_MS } from "@/core/domain/schemas";
import { formatDateTime, toMs } from "@/core/domain/time";
import type { Announcement, Invitation, Message, Notification, Team, WorkspaceSnapshot } from "@/core/domain/types";
import { settleTimer } from "@/core/timers";
import type { AdapterError } from "../adapter";

export type ServiceResult<T> =
  | { ok: true; next: WorkspaceSnapshot; value: T; teamIds?: string[] }
  /** `persist`: a state change to commit even though the call fails (for example recording an expiry). */
  | { ok: false; error: AdapterError; persist?: WorkspaceSnapshot };

const fail = (code: AdapterError["code"], message: string): { ok: false; error: AdapterError } => ({ ok: false, error: { code, message } });
const iso = (ms: number) => new Date(ms).toISOString();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";
const nameOf = (ws: WorkspaceSnapshot, id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Someone";

/** Add notifications, skipping any (recipient, eventKey) pair that already exists. */
export function addNotifications(ws: WorkspaceSnapshot, list: readonly Notification[]): { ws: WorkspaceSnapshot; added: Notification[] } {
  const seen = new Set(ws.notifications.map((n) => `${n.recipientId}|${n.eventKey}`));
  const ids = new Set(ws.notifications.map((n) => n.id));
  const added: Notification[] = [];
  for (const n of list) {
    const key = `${n.recipientId}|${n.eventKey}`;
    if (seen.has(key)) continue;
    let id = n.id;
    for (let i = 2; ids.has(id); i++) id = `${n.id}-${i}`;
    seen.add(key);
    ids.add(id);
    added.push({ ...n, id, message: n.message.slice(0, 300) });
  }
  return { ws: added.length ? { ...ws, notifications: [...ws.notifications, ...added] } : ws, added };
}

const note = (recipientId: string, eventType: Notification["eventType"], eventKey: string, entityId: string, message: string, createdAt: string): Notification => ({
  id: `ntf-${slug(eventKey)}-${slug(recipientId)}`.slice(0, 128),
  recipientId,
  eventType,
  eventKey,
  entityId,
  message,
  createdAt,
});

// ---------- conversations ----------

/** In-app notices for a new message: the other person in a direct thread, and assignees of a commented task. */
export function messageNotifications(ws: WorkspaceSnapshot, m: Message): Notification[] {
  if (m.deletedAt) return [];
  const who = nameOf(ws, m.authorId);
  const preview = m.body.length > 90 ? `${m.body.slice(0, 89)}…` : m.body;
  if (m.scope === "direct") {
    const thread = ws.directThreads.find((t) => t.id === m.scopeId);
    const other = thread?.memberIds.find((id) => id !== m.authorId);
    return other ? [note(other, "message_received", `message:${m.id}`, m.scopeId, `${who}: ${preview}`, m.createdAt)] : [];
  }
  if (m.scope === "task") {
    const task = ws.tasks.find((t) => t.id === m.scopeId);
    if (!task) return [];
    const to = new Set(ws.assignments.filter((a) => a.taskId === task.id).map((a) => a.memberId));
    to.delete(m.authorId);
    return [...to].map((r) => note(r, "task_comment", `comment:${m.id}`, task.id, `${who} commented on ${task.title}: ${preview}`.slice(0, 300), m.createdAt));
  }
  return [];
}

// ---------- invitations ----------

export function respondToInvitation(ws: WorkspaceSnapshot, id: string, response: "accepted" | "declined", nowMs: number): ServiceResult<Invitation> {
  const inv = ws.invitations.find((i) => i.id === id);
  if (!inv) return fail("NOT_FOUND", "This invitation does not exist.");
  if (inv.recipientId !== ws.currentUserId) return fail("FORBIDDEN", "Only the invited student can answer this invitation.");
  if (response !== "accepted" && response !== "declined") return fail("VALIDATION", "Choose accept or decline.");
  if (inv.status === response) return { ok: true, next: ws, value: inv };
  if (inv.status !== "pending") return fail("CONFLICT", `This invitation was already ${inv.status}.`);
  const replace = (next: Invitation) => ws.invitations.map((i) => (i.id === id ? next : i));
  if (nowMs < toMs(inv.createdAt)) return fail("VALIDATION", "Check the device clock. This invitation is dated in the future.");
  if (nowMs >= toMs(inv.expiresAt)) {
    const expired = { ...inv, status: "expired" as const };
    // Record the expiry, then refuse: an expired invitation is never extended silently.
    return { ok: false, error: { code: "EXPIRED", message: "This invitation expired. Ask for a new one." }, persist: { ...ws, invitations: replace(expired) } };
  }
  const team = ws.teams.find((t) => t.id === inv.teamId);
  if (!team) return fail("NOT_FOUND", "The team no longer exists.");
  if (response === "accepted" && !ws.teamMembers.some(m => m.teamId === team.id && m.profileId === inv.senderId && (m.role === "owner" || m.role === "manager"))) {
    return fail("FORBIDDEN", "The inviter can no longer add members. Ask a team manager for a new invitation.");
  }
  const updated: Invitation = { ...inv, status: response };
  let next: WorkspaceSnapshot = { ...ws, invitations: replace(updated) };
  const now = iso(nowMs);
  if (response === "accepted" && !ws.teamMembers.some((m) => m.teamId === inv.teamId && m.profileId === inv.recipientId)) {
    next = { ...next, teamMembers: [...next.teamMembers, { id: `tm-${slug(inv.teamId)}-${slug(inv.recipientId)}`, teamId: inv.teamId, profileId: inv.recipientId, role: "member", joinedAt: now }] };
  }
  if (response === "accepted") {
    next = addNotifications(next, [note(inv.senderId, "invitation_accepted", `invitation_accepted:${inv.id}`, team.id, `${nameOf(ws, inv.recipientId)} joined ${team.name}.`, now)]).ws;
  }
  return { ok: true, next, value: updated, teamIds: response === "accepted" ? [team.id] : [] };
}

export function sendInvitation(ws: WorkspaceSnapshot, input: { teamId: string; recipientId: string; purpose: string }, nowMs: number): ServiceResult<Invitation> {
  const team = ws.teams.find((t) => t.id === input.teamId);
  if (!team) return fail("NOT_FOUND", "No such team.");
  const role = ws.teamMembers.find((m) => m.teamId === team.id && m.profileId === ws.currentUserId)?.role;
  if (role !== "owner" && role !== "manager") return fail("FORBIDDEN", "Only the team's owner or manager can invite.");
  if (!ws.profiles.some((p) => p.id === input.recipientId)) return fail("NOT_FOUND", "No such student.");
  if (input.recipientId === ws.currentUserId) return fail("VALIDATION", "You cannot invite yourself.");
  if (ws.teamMembers.some((m) => m.teamId === team.id && m.profileId === input.recipientId)) return fail("CONFLICT", "This student is already in the team.");
  if (!canMessage(ws, input.recipientId)) return fail("FORBIDDEN", "Choose someone from a shared classroom or team.");
  if (ws.invitations.some((i) => i.teamId === team.id && i.recipientId === input.recipientId && i.status === "pending" && nowMs < toMs(i.expiresAt))) {
    return fail("CONFLICT", "An invitation to this student is already pending.");
  }
  const purpose = input.purpose.trim();
  if (!purpose) return fail("VALIDATION", "Say what the invitation is for.");
  const createdAt = iso(Math.floor(nowMs / 1000) * 1000);
  let id = `inv-${slug(team.id)}-${slug(input.recipientId)}-${Math.floor(nowMs / 1000)}`;
  for (let i = 2; ws.invitations.some((x) => x.id === id); i++) id = `${id}-${i}`;
  const inv: Invitation = { id, teamId: team.id, senderId: ws.currentUserId, recipientId: input.recipientId, purpose: purpose.slice(0, 200), createdAt, expiresAt: iso(toMs(createdAt) + INVITATION_TTL_MS), status: "pending" };
  const next = addNotifications({ ...ws, invitations: [...ws.invitations, inv] }, [
    note(input.recipientId, "invitation_received", `invitation_received:${id}`, team.id, `${nameOf(ws, ws.currentUserId)} invited you to ${team.name}: ${inv.purpose}. Expires in 12 hours.`, createdAt),
  ]).ws;
  return { ok: true, next, value: inv };
}

export function cancelInvitation(ws: WorkspaceSnapshot, id: string): ServiceResult<Invitation> {
  const inv = ws.invitations.find((i) => i.id === id);
  if (!inv) return fail("NOT_FOUND", "No such invitation.");
  if (inv.senderId !== ws.currentUserId) return fail("FORBIDDEN", "Only the sender can cancel this invitation.");
  if (inv.status !== "pending") return fail("CONFLICT", `This invitation is already ${inv.status}.`);
  const updated = { ...inv, status: "cancelled" as const };
  return { ok: true, next: { ...ws, invitations: ws.invitations.map((i) => (i.id === id ? updated : i)) }, value: updated };
}

export function createTeam(ws: WorkspaceSnapshot, input: { name: string; purpose?: string; dueAt: string }, nowMs: number): ServiceResult<Team> {
  const name = input.name.trim();
  if (!name) return fail("VALIDATION", "Give the team a name.");
  if (!(toMs(input.dueAt) > nowMs)) return fail("VALIDATION", "The deadline must be in the future.");
  let id = `team-${slug(name)}`;
  for (let i = 2; ws.teams.some((t) => t.id === id); i++) id = `team-${slug(name)}-${i}`;
  const team: Team = { id, projectId: `project-${id.slice(5)}`, name: name.slice(0, 160), dueAt: input.dueAt, scope: "private", revision: 1, ...(input.purpose?.trim() ? { purpose: input.purpose.trim().slice(0, 300) } : {}) };
  return {
    ok: true,
    next: { ...ws, teams: [...ws.teams, team], teamMembers: [...ws.teamMembers, { id: `tm-${slug(id)}-${slug(ws.currentUserId)}`, teamId: id, profileId: ws.currentUserId, role: "owner", joinedAt: iso(nowMs) }] },
    value: team,
  };
}

// ---------- announcements ----------

export interface AnnouncementInput {
  readonly classroomId: string;
  readonly kind: Announcement["kind"];
  readonly title: string;
  readonly eventAt?: string;
  readonly sourceUrl?: string;
  readonly sourceNote?: string;
}

const classroomRole = (ws: WorkspaceSnapshot, classroomId: string) => ws.classroomMembers.find((m) => m.classroomId === classroomId && m.profileId === ws.currentUserId)?.role;

export function submitAnnouncement(ws: WorkspaceSnapshot, input: AnnouncementInput, nowMs: number): ServiceResult<Announcement> {
  const role = classroomRole(ws, input.classroomId);
  if (!role) return fail("FORBIDDEN", "Only members of this classroom can post here.");
  const now = iso(nowMs);
  let id = `ann-${slug(input.title)}`;
  for (let i = 2; ws.announcements.some((a) => a.id === id); i++) id = `ann-${slug(input.title)}-${i}`;
  const ann: Announcement = {
    id,
    classroomId: input.classroomId,
    authorId: ws.currentUserId,
    kind: input.kind,
    title: input.title.trim().slice(0, 160),
    ...(input.eventAt ? { eventAt: input.eventAt } : {}),
    verification: role === "teacher" ? "teacher_confirmed" : "student_submitted",
    status: "active",
    ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
    ...(input.sourceNote?.trim() ? { sourceNote: input.sourceNote.trim().slice(0, 300) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  const recipients = ws.classroomMembers.filter((m) => m.classroomId === input.classroomId && m.profileId !== ws.currentUserId).map((m) => m.profileId);
  const label = ann.verification === "teacher_confirmed" ? "posted" : "shared (not yet confirmed by the teacher)";
  const next = addNotifications(
    { ...ws, announcements: [...ws.announcements, ann] },
    recipients.map((r) => note(r, "announcement_added", `announcement_added:${id}`, id, `${nameOf(ws, ws.currentUserId)} ${label}: ${ann.title}.`, now)),
  ).ws;
  return { ok: true, next, value: ann };
}

export interface AnnouncementReview {
  readonly action: "confirm" | "change" | "cancel";
  readonly eventAt?: string;
  readonly title?: string;
}

export function reviewAnnouncement(ws: WorkspaceSnapshot, id: string, review: AnnouncementReview, nowMs: number): ServiceResult<Announcement> {
  const ann = ws.announcements.find((a) => a.id === id);
  if (!ann) return fail("NOT_FOUND", "No such announcement.");
  if (classroomRole(ws, ann.classroomId) !== "teacher") return fail("FORBIDDEN", "Only this classroom's teacher can confirm, correct or cancel announcements.");
  if (review.action === "change" && !review.eventAt && !review.title) return fail("VALIDATION", "Give the corrected date or title.");
  const now = iso(nowMs);
  const updated: Announcement = {
    ...ann,
    verification: "teacher_confirmed",
    status: review.action === "confirm" ? (ann.status === "cancelled" ? "active" : ann.status) : review.action === "change" ? "changed" : "cancelled",
    ...(review.eventAt ? { eventAt: review.eventAt } : {}),
    ...(review.title?.trim() ? { title: review.title.trim().slice(0, 160) } : {}),
    updatedAt: now,
  };
  const examStatus = updated.status === "cancelled" ? "cancelled" : updated.status === "changed" ? "changed" : "scheduled";
  let next: WorkspaceSnapshot = {
    ...ws,
    announcements: ws.announcements.map((a) => (a.id === id ? updated : a)),
    exams: ws.exams.map((e) => (e.sourceAnnouncementId === id ? { ...e, verification: "confirmed" as const, status: examStatus, ...(updated.eventAt ? { dueAt: updated.eventAt } : {}) } : e)),
    events: ws.events.map((e) => (e.source?.type === "announcement" && e.source.id === id ? { ...e, verification: "confirmed" as const, status: examStatus, ...(updated.eventAt ? { start: updated.eventAt } : {}) } : e)),
    commitments: ws.commitments.map((c) => {
      if (c.sourceAnnouncementId !== id || !updated.eventAt || review.action !== "change") return c;
      const shift = toMs(updated.eventAt) - toMs(ann.eventAt ?? updated.eventAt);
      return { ...c, start: iso(toMs(c.start) + shift), end: iso(toMs(c.end) + shift) };
    }),
  };
  const type = review.action === "confirm" ? "announcement_confirmed" : "announcement_changed";
  const tz = ws.timeZone;
  const detail = review.action === "confirm" ? "confirmed by the teacher" : review.action === "cancel" ? "cancelled" : `changed${updated.eventAt ? ` to ${formatDateTime(updated.eventAt, tz)}` : ""}`;
  const recipients = ws.classroomMembers.filter((m) => m.classroomId === ann.classroomId && m.profileId !== ws.currentUserId).map((m) => m.profileId);
  next = addNotifications(next, recipients.map((r) => note(r, type, `${type}:${id}:${updated.updatedAt}`, id, `${updated.title}: ${detail}.`, now))).ws;
  // Linked blocking commitments feed planning, so teams of affected owners get a new revision.
  const owners = new Set(ws.commitments.filter((c) => c.sourceAnnouncementId === id).map((c) => c.ownerId));
  const teamIds = [...new Set(ws.teamMembers.filter((m) => owners.has(m.profileId)).map((m) => m.teamId))];
  return { ok: true, next, value: updated, teamIds };
}

// ---------- due events ----------

const DAY = 24 * 3_600_000;

/** Deliver due reminders, finished timers, exams within 3 days and tasks due within 24 hours, once each. */
export function processDue(ws: WorkspaceSnapshot, nowMs: number): { next: WorkspaceSnapshot; added: Notification[] } {
  const now = iso(nowMs);
  const me = ws.currentUserId;
  const tz = ws.timeZone;
  const list: Notification[] = [];
  const reminders = ws.reminders.map((r) => {
    if (r.firedAt || toMs(r.remindAt) > nowMs) return r;
    list.push(note(r.ownerId, "reminder_due", `reminder_due:${r.id}`, r.id, `Reminder: ${r.title}`, now));
    return { ...r, firedAt: now };
  });
  const timers = ws.timers.map((t) => {
    const settled = settleTimer(t, nowMs);
    if (settled.state === "finished" && t.state === "running") {
      list.push(note(t.ownerId, "timer_finished", `timer_finished:${t.id}`, t.id, `${t.label ?? "Your timer"} finished.`, now));
    }
    return settled;
  });
  for (const e of ws.exams) {
    if (e.ownerId !== me || e.verification !== "confirmed" || e.status === "cancelled" || !e.dueAt) continue;
    const dt = toMs(e.dueAt) - nowMs;
    if (dt > 0 && dt <= 3 * DAY) list.push(note(me, "exam_upcoming", `exam_upcoming:${e.id}:${e.dueAt}`, e.id, `${e.title} is on ${formatDateTime(e.dueAt, tz)}.`, now));
  }
  for (const t of ws.personalTasks) {
    if (t.ownerId !== me || t.status === "done" || !t.dueAt) continue;
    const dt = toMs(t.dueAt) - nowMs;
    if (dt > 0 && dt <= DAY) list.push(note(me, "task_due", `task_due:${t.id}:${t.dueAt}`, t.id, `${t.title} is due ${formatDateTime(t.dueAt, tz)}.`, now));
  }
  const mine = new Set(ws.assignments.filter((a) => a.memberId === me).map((a) => a.taskId));
  for (const t of ws.tasks) {
    if (!mine.has(t.id) || t.status === "done") continue;
    const dt = toMs(t.dueAt) - nowMs;
    if (dt > 0 && dt <= DAY) list.push(note(me, "task_due", `task_due:${t.id}:${t.dueAt}`, t.id, `${t.title} is due ${formatDateTime(t.dueAt, tz)}.`, now));
  }
  const changed = reminders.some((r, i) => r !== ws.reminders[i]) || timers.some((t, i) => t !== ws.timers[i]);
  const base = changed ? { ...ws, reminders, timers } : ws;
  const { ws: next, added } = addNotifications(base, list);
  return { next, added };
}
