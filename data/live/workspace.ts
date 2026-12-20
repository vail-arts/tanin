import { WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import type { WorkspaceSnapshot as WS } from "@/core/domain/types";
import { canUseScope } from "@/core/domain/collab";
import { toPlanRequest } from "@/core/domain/planning";
import { clip, subtractIntervals, mergeIntervals } from "@/core/workload/intervals";
import { createLocalWorkspace, type OnboardingAnswers } from "../local/seed";

export type Seat = { user: string; division: string; school: string; grade: 11 | 12; stream: string; section: string; role: "student" | "teacher" };
type Settings = Pick<WS, "widgets" | "bopsSettings">;
export type Division = { workspace: WS; settings: Record<string, Settings> };

export function join(previous: Division | null, seat: Seat, answers: OnboardingAnswers, now: Date): Division {
  const { user, division, school, grade, stream, section, role } = seat;
  const seed = createLocalWorkspace(answers, now);
  const key = (id: string) => user + ":" + id;
  const own = <T extends { id: string }>(r: T) => ({ ...r, id: key(r.id), ownerId: user });
  const base = previous?.workspace;
  if (base?.profiles.some(p => p.id === user)) throw Error("Already joined");
  const workspace = WorkspaceSnapshotSchema.parse({
    ...(base ?? seed), mode: "live", label: "Shared classroom", currentUserId: user,
    timeZone: seed.timeZone, widgets: seed.widgets, bopsSettings: seed.bopsSettings,
    profiles: [...(base?.profiles ?? []), { ...seed.profiles[0], id: user, schoolId: school, classLevel: grade, stream, section }],
    privateProfiles: [...(base?.privateProfiles ?? []), { ...seed.privateProfiles[0], profileId: user }],
    subjects: [...(base?.subjects ?? []), ...seed.subjects.map(own)],
    chapters: [...(base?.chapters ?? []), ...seed.chapters.map(c => ({ ...c, id: key(c.id), subjectId: key(c.subjectId) }))],
    exams: [...(base?.exams ?? []), ...seed.exams.map(e => ({ ...own(e), subjectId: e.subjectId && key(e.subjectId) }))],
    notes: [...(base?.notes ?? []), ...seed.notes.map(own)],
    routines: [...(base?.routines ?? []), ...seed.routines.map(own)],
    classrooms: [{ id: division, name: grade + " " + stream + " " + section, classLevel: grade, stream, section, subjects: [] }],
    classroomMembers: [...(base?.classroomMembers ?? []), { id: user, classroomId: division, profileId: user, role }],
  });
  return save(previous, workspace);
}

export function save(previous: Division | null, workspace: WS): Division {
  const { currentUserId, widgets, bopsSettings } = workspace;
  return { workspace, settings: { ...previous?.settings, [currentUserId]: { widgets, bopsSettings } } };
}

export function acting(doc: Division, seat: Seat): WS {
  const { user, division, role } = seat;
  const ws = doc.workspace;
  const profile = ws.profiles.find(p => p.id === user);
  if (!profile || !ws.classroomMembers.some(m => m.classroomId === division && m.profileId === user && m.role === role)) throw Error("Invalid membership");
  return { ...ws, ...doc.settings[user], currentUserId: user, timeZone: profile.timezone };
}

// Explicit projection. Never send the stored division document to the browser.
export function visible(ws: WS, now: Date): WS {
  const me = ws.currentUserId;
  const mine = (r: { ownerId: string }) => r.ownerId === me;
  const subjects = ws.subjects.filter(mine);
  const ids = new Set(ws.teamMembers.filter(m => m.profileId === me).map(m => m.teamId));
  const teams = ws.teams.filter(t => ids.has(t.id));
  const tasks = ws.tasks.filter(t => teams.some(g => g.projectId === t.projectId));
  const availability = ws.availability.filter(a => a.memberId === me);
  // Share only usable project slots. Other projects and personal commitments stay private.
  const interval = (w: {start: string; end: string}) => ({ s: Date.parse(w.start), e: Date.parse(w.end) });
  for (const team of teams) {
    // Visible projects are already accounted for by planning in the browser.
    const hidden = ws.tasks.filter(t => !tasks.includes(t));
    const request = toPlanRequest({ ...ws, tasks: hidden }, team.id, now.toISOString());
    if (!request.ok) continue;
    for (const member of request.value.members) {
      if (member.id === me) continue;
      const slots = clip(subtractIntervals(mergeIntervals(member.availableWindows.map(interval)), mergeIntervals(member.blockedWindows.map(interval))), interval(request.value.horizon));
      slots.forEach(({s,e}, index) => availability.push({
        id: "shared." + availability.length + "." + index, memberId: member.id,
        start: new Date(s).toISOString(), end: new Date(e).toISOString(),
      }));
    }
  }
  return WorkspaceSnapshotSchema.parse({
    schemaVersion: ws.schemaVersion, mode: "live", label: ws.label, seededAt: ws.seededAt, timeZone: ws.timeZone,
    currentUserId: me, widgets: ws.widgets, bopsSettings: ws.bopsSettings,
    profiles: ws.profiles.map(p => p.id === me ? p : { id: p.id, displayName: p.displayName, timezone: p.timezone, skills: p.skills, subjects: [], interests: [] }),
    privateProfiles: ws.privateProfiles.filter(p => p.profileId === me), subjects,
    chapters: ws.chapters.filter(c => subjects.some(s => s.id === c.subjectId)), exams: ws.exams.filter(mine),
    classrooms: ws.classrooms, classroomMembers: ws.classroomMembers, announcements: ws.announcements,
    teams, tasks, teamMembers: ws.teamMembers.filter(m => ids.has(m.teamId)),
    invitations: ws.invitations.filter(i => i.senderId === me || i.recipientId === me),
    assignments: ws.assignments.filter(a => tasks.some(t => t.id === a.taskId)),
    personalTasks: ws.personalTasks.filter(mine), availability, commitments: ws.commitments.filter(mine),
    routines: ws.routines.filter(mine), events: ws.events.filter(mine), notes: ws.notes.filter(mine),
    opportunities: ws.opportunities.filter(mine), notifications: ws.notifications.filter(n => n.recipientId === me),
    timers: ws.timers.filter(mine), reminders: ws.reminders.filter(mine),
    messages: ws.messages.filter(m => canUseScope(ws, m.scope, m.scopeId)),
    directThreads: ws.directThreads.filter(t => t.memberIds.includes(me)),
    teamNotes: ws.teamNotes.filter(n => ids.has(n.teamId)), ideas: ws.ideas.filter(i => ids.has(i.teamId)),
  });
}
