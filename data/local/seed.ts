/**
 * The student's own workspace, built from onboarding answers and stored in this browser only.
 * No account, nothing leaves the device. Weekly blocks (school, tuition, free project time) become routines that
 * repeat every week (core/domain/routines.ts).
 */
import { WORKSPACE_SCHEMA_VERSION } from "@/core/domain/schemas";
import { zonedTimeToUtc } from "@/core/domain/time";
import type { Commitment, Routine, WorkspaceSnapshot } from "@/core/domain/types";

export const LOCAL_STORAGE_KEY = "tanin:local:workspace";
export const LOCAL_LABEL = "Your workspace · this browser only";
export const LOCAL_USER_ID = "me";

export interface WeeklyBlock {
  /** 0 = Sunday ... 6 = Saturday */
  readonly weekdays: readonly number[];
  readonly start: string; // HH:MM
  readonly end: string; // HH:MM
}

export interface OnboardingAnswers {
  readonly displayName: string;
  readonly classLevel?: 11 | 12;
  readonly stream?: string;
  readonly section?: string;
  readonly ageBand?: "under_16" | "16_17" | "18_plus";
  readonly timeZone: string;
  readonly subjects: readonly string[];
  readonly chapters: readonly { readonly subject: string; readonly title: string; readonly done: boolean }[];
  readonly skills: readonly { readonly name: string; readonly level: 1 | 2 | 3 | 4 | 5 }[];
  readonly interests: readonly string[];
  readonly goals?: string;
  readonly freeTime: readonly WeeklyBlock[];
  readonly commitments: readonly (WeeklyBlock & { readonly kind: Commitment["kind"]; readonly label: string })[];
  readonly exams: readonly { readonly subject: string; readonly title: string; readonly date?: string /* YYYY-MM-DD */ }[];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function createLocalWorkspace(a: OnboardingAnswers, now: Date): WorkspaceSnapshot {
  const tz = a.timeZone;
  const me = LOCAL_USER_ID;
  const nowIso = now.toISOString();
  const subjects = [...new Set(a.subjects.map((s) => s.trim()).filter(Boolean))].slice(0, 20);
  // Distinct names may transliterate to the same ASCII slug, including every non-Latin name.
  const ids = new Map<string, string>();
  const uniqueSlug = (name: string) => {
    const key = name.normalize("NFKC").trim().toLowerCase();
    const known = ids.get(key);
    if (known) return known;
    const base = slug(key);
    let id = base;
    for (let n = 2; [...ids.values()].includes(id); n++) id = base + "-" + n;
    ids.set(key, id);
    return id;
  };
  const skillId = uniqueSlug;
  const skills = a.skills
    .filter((s) => s.name.trim())
    .slice(0, 40)
    .map((s) => ({ id: skillId(s.name), name: s.name.trim().slice(0, 80), level: s.level }))
    .filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i);
  ids.clear();
  const subjectId = (name: string) => `subj-${uniqueSlug(name)}`;
  // Weekly time is stored as routines and expanded on demand, so it never runs out after a fixed number of days.
  const validBlock = (b: WeeklyBlock) => b.weekdays.length > 0 && toMin(b.end) > toMin(b.start);
  const routines: Routine[] = [
    ...a.freeTime.filter(validBlock).map((b, i) => ({ id: `rt-free-${i}`, ownerId: me, type: "free" as const, weekdays: [...new Set(b.weekdays)].sort(), start: b.start, end: b.end })),
    ...a.commitments.filter(validBlock).map((c, i) => ({ id: `rt-busy-${i}`, ownerId: me, type: "busy" as const, kind: c.kind, label: c.label.trim().slice(0, 120) || c.kind, weekdays: [...new Set(c.weekdays)].sort(), start: c.start, end: c.end })),
  ];
  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    mode: "local",
    label: LOCAL_LABEL,
    seededAt: nowIso,
    timeZone: tz,
    currentUserId: me,
    profiles: [
      {
        id: me,
        displayName: a.displayName.trim().slice(0, 80),
        ...(a.classLevel ? { classLevel: a.classLevel } : {}),
        ...(a.stream?.trim() ? { stream: a.stream.trim().slice(0, 60) } : {}),
        ...(a.section?.trim() ? { section: a.section.trim().slice(0, 20) } : {}),
        timezone: tz,
        subjects,
        skills,
        interests: [...new Set(a.interests.map((i) => i.trim()).filter(Boolean))].slice(0, 20),
      },
    ],
    privateProfiles: [{ profileId: me, ...(a.ageBand ? { ageBand: a.ageBand } : {}), ...(a.goals?.trim() ? { goals: a.goals.trim().slice(0, 500) } : {}), contactVisibility: "nobody" }],
    subjects: subjects.map((name) => ({ id: subjectId(name), ownerId: me, name })),
    chapters: a.chapters
      .filter((c) => subjects.includes(c.subject) && c.title.trim())
      .map((c, i) => ({ id: `ch-${i}-${slug(c.title)}`, subjectId: subjectId(c.subject), title: c.title.trim().slice(0, 160), status: c.done ? ("done" as const) : ("todo" as const) })),
    exams: a.exams
      .filter((e) => subjects.includes(e.subject) && e.title.trim())
      .map((e, i) => ({
        id: `exam-${i}-${slug(e.title)}`,
        ownerId: me,
        subjectId: subjectId(e.subject),
        title: e.title.trim().slice(0, 160),
        ...(e.date && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? { dueAt: zonedTimeToUtc({ year: +e.date.slice(0, 4), month: +e.date.slice(5, 7), day: +e.date.slice(8, 10), hour: 9, minute: 0 }, tz) } : {}),
        // The student typed it in: their own record, but not confirmed by a teacher.
        verification: "tentative" as const,
        status: "scheduled" as const,
      })),
    classrooms: [],
    classroomMembers: [],
    teams: [],
    teamMembers: [],
    invitations: [],
    tasks: [],
    assignments: [],
    personalTasks: [],
    availability: [],
    commitments: [],
    routines,
    announcements: [],
    events: [],
    notes: [{ id: "note-welcome", ownerId: me, title: "Notes", body: "", updatedAt: nowIso }],
    opportunities: [],
    notifications: [],
    widgets: [
      { widgetId: "w-today", type: "today_plan", order: 0, gridSpan: 1, collapsed: false, settings: {} },
      { widgetId: "w-deadline", type: "nearest_deadline", order: 1, gridSpan: 1, collapsed: false, settings: {} },
      { widgetId: "w-progress", type: "subject_progress", order: 2, gridSpan: 1, collapsed: false, settings: {} },
      { widgetId: "w-notes", type: "notes", order: 3, gridSpan: 1, collapsed: false, settings: {} },
    ],
    bopsSettings: { color: "ink", accessory: "none", size: "medium", tone: "calm", motion: "full", voiceEnabled: false, position: { x: 1, y: 1 }, minimized: false },
    timers: [],
    reminders: [],
    messages: [],
    directThreads: [],
    teamNotes: [],
    ideas: [],
  };
}
