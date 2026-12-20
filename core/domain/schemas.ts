/**
 * Canonical runtime validators for TANIN. Types are inferred from these schemas (see ./types.ts),
 * so the shapes are defined exactly once. Minimum shapes follow docs/INTEGRATION.md.
 * Additive optional fields are marked "extension" and listed in docs/INTERFACES.md.
 */
import { z } from "zod";
import { isIsoInstant, toMs } from "./time";
import { isSafeExternalUrl, isSafeInternalPath } from "./urls";

// ---------- primitives ----------
export const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/, "IDs may contain letters, digits, '_', '-', '.', ':' only");

export const IsoTimeSchema = z
  .string()
  .refine(isIsoInstant, "Expected an ISO-8601 instant with Z or an explicit offset");

export const TimeZoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown IANA time zone");

/** Wall-clock "HH:MM" (24h), used for theme schedules and quiet hours. */
export const ClockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM (24-hour)");

/** Positive integer minutes. Capped at 7 days: one contiguous task is never longer than that in MVP. */
export const PositiveMinutesSchema = z.number().int().positive().max(7 * 24 * 60);

export const SkillLevelSchema = z.literal([1, 2, 3, 4, 5]);
export const TaskPrioritySchema = z.literal([1, 2, 3]);
export const TaskStatusSchema = z.enum(["todo", "in_progress", "done"]);
export const InvitationStatusSchema = z.enum(["pending", "accepted", "declined", "expired", "cancelled"]);
export const MembershipRoleSchema = z.enum(["owner", "manager", "member"]);

const NameSchema = z.string().trim().min(1).max(80);
const TitleSchema = z.string().trim().min(1).max(160);
const HttpsUrlSchema = z.string().refine(isSafeExternalUrl, "Only https links are allowed");
const AvatarUrlSchema = z
  .string()
  .refine((u) => isSafeExternalUrl(u) || isSafeInternalPath(u), "Avatar must be an https URL or an app path");

const windowRefinement = <T extends { start: string; end: string }>(w: T) => toMs(w.end) > toMs(w.start);
const windowMessage = { message: "end must be after start (half-open interval)", path: ["end"] };

export const TimeWindowSchema = z.object({ start: IsoTimeSchema, end: IsoTimeSchema }).refine(windowRefinement, windowMessage);

function uniqueBy<T>(key: (item: T) => string, label: string) {
  return (items: readonly T[], ctx: z.RefinementCtx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const k = key(item);
      if (seen.has(k)) ctx.addIssue({ code: "custom", message: `Duplicate ${label} "${k}"`, path: [index] });
      seen.add(k);
    });
  };
}

// ---------- skills and profiles ----------
export const SkillSchema = z.object({ id: IdSchema, name: NameSchema, level: SkillLevelSchema });
export const SkillRequirementSchema = z.object({ skillId: IdSchema, minimum: SkillLevelSchema });

export const ProfileSchema = z.object({
  id: IdSchema,
  displayName: NameSchema,
  avatarUrl: AvatarUrlSchema.optional(),
  classLevel: z.literal([11, 12]).optional(),
  stream: z.string().trim().min(1).max(60).optional(),
  schoolId: IdSchema.optional(),
  section: z.string().trim().min(1).max(20).optional(),
  timezone: TimeZoneSchema,
  subjects: z.array(NameSchema).max(20),
  skills: z.array(SkillSchema).max(40).superRefine(uniqueBy((s) => s.id, "skill")),
  interests: z.array(NameSchema).max(20),
});

/** Owner-only fields, physically separate from the shareable profile. */
export const PrivateProfileSchema = z.object({
  profileId: IdSchema,
  ageBand: z.enum(["under_16", "16_17", "18_plus"]).optional(),
  goals: z.string().max(500).optional(),
  contactVisibility: z.enum(["nobody", "teammates"]),
});

// ---------- teams, tasks, planning ----------
export const TeamSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  name: TitleSchema,
  dueAt: IsoTimeSchema,
  scope: z.enum(["classroom", "private"]),
  revision: z.number().int().nonnegative(),
  purpose: z.string().trim().max(300).optional(), // extension
  classroomId: IdSchema.optional(), // extension
});

export const TeamMemberSchema = z.object({
  id: IdSchema,
  teamId: IdSchema,
  profileId: IdSchema,
  role: MembershipRoleSchema,
  joinedAt: IsoTimeSchema,
});

export const LockedAssignmentSchema = z
  .object({ memberId: IdSchema, start: IsoTimeSchema, end: IsoTimeSchema })
  .refine(windowRefinement, windowMessage);

export const TaskSchema = z
  .object({
    id: IdSchema,
    projectId: IdSchema,
    title: TitleSchema,
    durationMinutes: PositiveMinutesSchema,
    dueAt: IsoTimeSchema,
    priority: TaskPrioritySchema,
    requiredSkills: z.array(SkillRequirementSchema).max(10).superRefine(uniqueBy((r) => r.skillId, "required skill")),
    dependencyIds: z.array(IdSchema).max(50).superRefine(uniqueBy((d) => d, "dependency")),
    status: TaskStatusSchema,
    completedAt: IsoTimeSchema.optional(),
    lockedAssignment: LockedAssignmentSchema.optional(),
  })
  .superRefine((task, ctx) => {
    if (task.dependencyIds.includes(task.id)) {
      ctx.addIssue({ code: "custom", message: "A task cannot depend on itself", path: ["dependencyIds"] });
    }
    if (task.completedAt !== undefined && task.status !== "done") {
      ctx.addIssue({ code: "custom", message: "completedAt is only valid for done tasks", path: ["completedAt"] });
    }
  });

/** Derived planning view of an accepted member. Unknown keys (such as private labels) are stripped. */
export const PlanningMemberSchema = z.object({
  id: IdSchema,
  role: MembershipRoleSchema,
  skills: z.array(SkillSchema).superRefine(uniqueBy((s) => s.id, "skill")),
  availableWindows: z.array(TimeWindowSchema),
  blockedWindows: z.array(TimeWindowSchema),
});

export const AssignmentEvidenceSchema = z.object({
  requiredSkillsMatched: z.number().int().nonnegative(),
  skillScore: z.number().min(0).max(1),
  projectedUtilisation: z.number().nonnegative(),
  slackScore: z.number().min(0).max(1),
});

export const AssignmentSchema = z
  .object({
    taskId: IdSchema,
    memberId: IdSchema,
    start: IsoTimeSchema,
    end: IsoTimeSchema,
    score: z.number().optional(),
    locked: z.boolean(),
    reasonCodes: z.array(z.string().min(1).max(64)),
    evidence: AssignmentEvidenceSchema.optional(),
  })
  .refine(windowRefinement, windowMessage);

export const PlanRequestSchema = z.object({
  projectId: IdSchema,
  revision: z.number().int().nonnegative(),
  projectDueAt: IsoTimeSchema,
  horizon: TimeWindowSchema,
  members: z.array(PlanningMemberSchema),
  tasks: z.array(TaskSchema),
  /** Extension: the persisted (manual, non-locked) plan, used for "before" metrics and change lists. */
  currentAssignments: z.array(AssignmentSchema).optional(),
});

export const WorkloadMetricSchema = z.object({
  memberId: IdSchema,
  capacityMinutes: z.number().int().nonnegative(),
  assignedMinutes: z.number().int().nonnegative(),
  utilisationPercent: z.number().nonnegative().nullable(),
  overloadMinutes: z.number().int().nonnegative(),
});

export const PlanResultSchema = z.object({
  projectId: IdSchema,
  requestRevision: z.number().int().nonnegative(),
  algorithmVersion: z.string().min(1),
  assignments: z.array(AssignmentSchema),
  unassigned: z.array(z.object({ taskId: IdSchema, reasonCodes: z.array(z.string().min(1)) })),
  conflicts: z.array(
    z.object({ code: z.string().min(1), taskIds: z.array(IdSchema), memberIds: z.array(IdSchema), message: z.string() }),
  ),
  metrics: z.array(WorkloadMetricSchema),
  canApply: z.boolean(),
});

// ---------- invitations ----------
export const INVITATION_TTL_MS = 12 * 60 * 60 * 1000;

export const InvitationSchema = z
  .object({
    id: IdSchema,
    teamId: IdSchema,
    senderId: IdSchema,
    recipientId: IdSchema,
    purpose: z.string().trim().min(1).max(200),
    createdAt: IsoTimeSchema,
    expiresAt: IsoTimeSchema,
    status: InvitationStatusSchema,
  })
  .superRefine((inv, ctx) => {
    if (toMs(inv.expiresAt) - toMs(inv.createdAt) !== INVITATION_TTL_MS) {
      ctx.addIssue({ code: "custom", message: "expiresAt must be exactly createdAt + 12 hours", path: ["expiresAt"] });
    }
    if (inv.senderId === inv.recipientId) {
      ctx.addIssue({ code: "custom", message: "Sender and recipient must differ", path: ["recipientId"] });
    }
  });

// ---------- classroom, academics, calendar ----------
export const ClassroomSchema = z.object({
  id: IdSchema,
  name: TitleSchema,
  classLevel: z.literal([11, 12]),
  stream: z.string().trim().min(1).max(60),
  section: z.string().trim().min(1).max(20),
  subjects: z.array(NameSchema).max(20),
});

export const ClassroomMemberSchema = z.object({
  id: IdSchema,
  classroomId: IdSchema,
  profileId: IdSchema,
  role: z.enum(["student", "teacher"]),
});

export const AnnouncementSchema = z.object({
  id: IdSchema,
  classroomId: IdSchema,
  authorId: IdSchema,
  kind: z.enum(["exam", "project", "hackathon", "practical", "general"]),
  title: TitleSchema,
  eventAt: IsoTimeSchema.optional(),
  verification: z.enum(["student_submitted", "teacher_confirmed"]),
  status: z.enum(["active", "changed", "cancelled"]),
  sourceUrl: HttpsUrlSchema.optional(),
  sourceNote: z.string().trim().max(300).optional(), // extension
  createdAt: IsoTimeSchema,
  updatedAt: IsoTimeSchema,
});

export const SubjectSchema = z.object({ id: IdSchema, ownerId: IdSchema, name: NameSchema });

export const ChapterSchema = z.object({
  id: IdSchema,
  subjectId: IdSchema,
  title: TitleSchema,
  status: z.enum(["todo", "in_progress", "done"]),
});

/** dueAt is optional: an unknown tentative date stays unknown rather than becoming a false fact. */
export const ExamSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  subjectId: IdSchema,
  title: TitleSchema,
  dueAt: IsoTimeSchema.optional(),
  verification: z.enum(["tentative", "confirmed"]),
  status: z.enum(["scheduled", "changed", "cancelled"]),
  sourceAnnouncementId: IdSchema.optional(),
});

export const AvailabilityWindowSchema = z
  .object({ id: IdSchema, memberId: IdSchema, start: IsoTimeSchema, end: IsoTimeSchema })
  .refine(windowRefinement, windowMessage);

/** Owner-private commitments. The label never leaves the owner's views; planning receives bare intervals. */
export const CommitmentSchema = z
  .object({
    id: IdSchema,
    ownerId: IdSchema,
    kind: z.enum(["school", "tuition", "study", "exam", "personal", "other_project"]),
    label: z.string().trim().min(1).max(120),
    start: IsoTimeSchema,
    end: IsoTimeSchema,
    blocking: z.boolean(),
    sourceAnnouncementId: IdSchema.optional(),
  })
  .refine(windowRefinement, windowMessage);

const ClockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const LocalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine(d => isIsoInstant(d + "T00:00Z"), "Choose a real date");

/**
 * A weekly routine: free project time or a busy block (school, tuition...) that repeats on given weekdays at the
 * same local clock time, optionally between two dates. Expanded on demand for any horizon (core/domain/routines.ts),
 * so it never runs out and follows daylight-saving changes. Busy labels are private like commitments.
 */
export const RoutineSchema = z
  .object({
    id: IdSchema,
    ownerId: IdSchema,
    type: z.enum(["free", "busy"]),
    kind: z.enum(["school", "tuition", "study", "exam", "personal", "other_project"]).optional(),
    label: z.string().trim().max(120).optional(),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(days => new Set(days).size === days.length, "Choose each day once"),
    start: ClockSchema,
    end: ClockSchema,
    from: LocalDateSchema.optional(),
    until: LocalDateSchema.optional(),
  })
  .refine((r) => r.end > r.start, { message: "A routine must end after it starts on the same day", path: ["end"] })
  .refine((r) => !r.from || !r.until || r.until >= r.from, { message: "The end date must not be before the start date", path: ["until"] });

export const PersonalTaskSchema = z
  .object({
    id: IdSchema,
    ownerId: IdSchema,
    title: TitleSchema,
    dueAt: IsoTimeSchema.optional(),
    durationMinutes: PositiveMinutesSchema.optional(),
    subjectId: IdSchema.optional(),
    priority: TaskPrioritySchema,
    status: TaskStatusSchema,
    completedAt: IsoTimeSchema.optional(),
  })
  .refine((t) => t.completedAt === undefined || t.status === "done", {
    message: "completedAt is only valid for done tasks",
    path: ["completedAt"],
  });

export const CalendarEventSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  title: TitleSchema,
  category: z.enum(["academic", "project", "competition", "personal"]),
  start: IsoTimeSchema,
  end: IsoTimeSchema.optional(),
  verification: z.enum(["tentative", "confirmed"]),
  status: z.enum(["scheduled", "changed", "cancelled"]),
  source: z.object({ type: z.enum(["announcement", "task", "exam"]), id: IdSchema }).optional(),
});

export const NoteSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  title: z.string().trim().min(1).max(120),
  body: z.string().max(5000),
  updatedAt: IsoTimeSchema,
});

export const OpportunitySchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  title: TitleSchema,
  kind: z.enum(["hackathon", "competition", "olympiad", "workshop", "other"]),
  sourceUrl: HttpsUrlSchema,
  verification: z.enum(["unverified", "verified", "manual"]),
  mode: z.enum(["online", "offline", "hybrid", "unknown"]),
  eligibility: z.string().trim().max(300),
  registrationDeadline: IsoTimeSchema.optional(),
  eventDate: IsoTimeSchema.optional(),
  status: z.enum(["saved", "submitted"]),
  sample: z.boolean(),
});

// ---------- collaboration ----------
/** Where a message lives: a team's chat, a task's comments, or a two-person direct thread. */
export const MESSAGE_SCOPES = ["team", "task", "direct"] as const;

export const MessageSchema = z
  .object({
    id: IdSchema,
    scope: z.enum(MESSAGE_SCOPES),
    scopeId: IdSchema,
    authorId: IdSchema,
    body: z.string().trim().max(2000),
    createdAt: IsoTimeSchema,
    editedAt: IsoTimeSchema.optional(),
    /** A removed message keeps its place in the conversation with its text cleared. */
    deletedAt: IsoTimeSchema.optional(),
  })
  .superRefine((m, ctx) => {
    if (!m.deletedAt && m.body.length === 0) ctx.addIssue({ code: "custom", message: "Write a message first.", path: ["body"] });
    if (m.deletedAt && m.body.length > 0) ctx.addIssue({ code: "custom", message: "A removed message has no text.", path: ["body"] });
  });

export const DirectThreadSchema = z
  .object({
    id: IdSchema,
    memberIds: z.tuple([IdSchema, IdSchema]),
    createdAt: IsoTimeSchema,
    /** When each participant last read the thread. */
    readAt: z.record(IdSchema, IsoTimeSchema).default({}),
  })
  .superRefine((t, ctx) => {
    if (t.memberIds[0] >= t.memberIds[1]) ctx.addIssue({ code: "custom", message: "Participants are two different people, in sorted order.", path: ["memberIds"] });
  });

export const TeamNoteSchema = z.object({
  id: IdSchema,
  teamId: IdSchema,
  title: TitleSchema,
  body: z.string().max(10_000),
  createdById: IdSchema,
  updatedById: IdSchema,
  createdAt: IsoTimeSchema,
  updatedAt: IsoTimeSchema,
});

export const IdeaSchema = z.object({
  id: IdSchema,
  teamId: IdSchema,
  authorId: IdSchema,
  title: TitleSchema,
  detail: z.string().trim().max(1000).optional(),
  status: z.enum(["open", "adopted", "parked"]),
  votes: z.array(IdSchema).max(100).refine((v) => new Set(v).size === v.length, "One vote per person"),
  createdAt: IsoTimeSchema,
});

// ---------- notifications ----------
export const NotificationEventTypeSchema = z.enum([
  "invitation_received",
  "invitation_accepted",
  "invitation_expired",
  "announcement_added",
  "announcement_confirmed",
  "announcement_changed",
  "exam_upcoming",
  "task_due",
  "overload_detected",
  "plan_applied",
  "task_completed",
  "timer_finished",
  "reminder_due", // extension: SET_REMINDER delivery in-app
  "message_received",
  "task_comment",
]);

export const NotificationSchema = z.object({
  id: IdSchema,
  recipientId: IdSchema,
  eventType: NotificationEventTypeSchema,
  /** Idempotency key; (recipientId, eventKey) is unique. */
  eventKey: z.string().min(1).max(200),
  entityId: IdSchema,
  message: z.string().trim().min(1).max(300),
  createdAt: IsoTimeSchema,
  readAt: IsoTimeSchema.optional(),
  delivery: z
    .object({
      channel: z.enum(["in_app", "push", "email"]),
      state: z.enum(["disabled", "unsupported", "queued", "sent", "failed"]),
    })
    .optional(),
});

// ---------- personal settings ----------
export const BopsSettingsSchema = z.object({
  color: z.enum(["ink", "graphite", "stone", "sage"]),
  accessory: z.enum(["none", "hat", "beanie", "glasses", "headphones", "scarf", "bowtie"]),
  size: z.enum(["small", "medium", "large"]),
  tone: z.enum(["calm", "playful", "focused"]),
  motion: z.enum(["full", "reduced", "static"]),
  voiceEnabled: z.boolean(),
  /** Normalised to the available viewport (0..1), clamped on restore. */
  position: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  minimized: z.boolean(),
  /** Hidden entirely from every page until turned back on in Settings (extension). */
  hidden: z.boolean().optional(),
  /** Original BOPS variants from TAIVYN: a tuft (boy) or a bow (girl), shown when no accessory is worn (extension). */
  variant: z.enum(["boy", "girl"]).optional(),
  quietHours: z.object({ start: ClockTimeSchema, end: ClockTimeSchema }).optional(),
});

export const TimerSchema = z
  .object({
    id: IdSchema,
    ownerId: IdSchema,
    kind: z.enum(["timer", "stopwatch"]),
    label: z.string().trim().max(80).optional(),
    startedAt: IsoTimeSchema,
    targetDurationMs: z.number().int().positive().max(24 * 60 * 60 * 1000).optional(),
    elapsedBeforePauseMs: z.number().int().nonnegative(),
    state: z.enum(["running", "paused", "stopped", "finished"]),
    runningSince: IsoTimeSchema.optional(),
  })
  .refine((t) => (t.state === "running") === (t.runningSince !== undefined), {
    message: "runningSince is required exactly when the timer is running",
    path: ["runningSince"],
  })
  .refine((t) => t.kind === "stopwatch" || t.targetDurationMs !== undefined, {
    message: "A countdown timer needs a target duration",
    path: ["targetDurationMs"],
  });

/** In-app reminder (extension for BOPS SET_REMINDER). Delivered as a notification when due; no push or email. */
export const ReminderSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  title: z.string().trim().min(1).max(120),
  remindAt: IsoTimeSchema,
  createdAt: IsoTimeSchema,
  firedAt: IsoTimeSchema.optional(),
});

export const WIDGET_TYPES = [
  "today_plan",
  "nearest_deadline",
  "team_workload",
  "notes",
  "exam_countdown",
  "subject_progress",
  "timetable",
  "calendar",
  "timer",
  "opportunities",
  "quick_links",
] as const;

export const WidgetLayoutSchema = z.object({
  widgetId: IdSchema,
  type: z.enum(WIDGET_TYPES),
  order: z.number().int().nonnegative().max(100),
  gridSpan: z.literal([1, 2, 3]),
  collapsed: z.boolean(),
  pinned: z.boolean().optional(),
  settings: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()])),
});

// ---------- command results (BOPS) ----------
export const CommandActionSchema = z
  .object({
    label: z.string().trim().min(1).max(60),
    route: z.string().refine(isSafeInternalPath, "Command routes must be in-app paths").optional(),
    actionId: z.string().min(1).max(64).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((a) => (a.route === undefined) !== (a.actionId === undefined), {
    message: "An action needs exactly one of route or actionId",
  });

export const CommandResultSchema = z.object({
  kind: z.enum(["info", "list", "success", "confirm", "clarify", "unsupported", "error"]),
  message: z.string().min(1).max(500),
  data: z.unknown().optional(),
  actions: z.array(CommandActionSchema).max(6),
  errorCode: z.string().min(1).max(64).optional(),
});

// ---------- whole workspace ----------
export const WORKSPACE_SCHEMA_VERSION = 2 as const;

const withIds = <T extends z.ZodType<{ id: string }>>(schema: T, label: string) =>
  z.array(schema).superRefine(uniqueBy((r: { id: string }) => r.id, label));

export const WorkspaceSnapshotSchema = z
  .object({
    schemaVersion: z.literal(WORKSPACE_SCHEMA_VERSION),
    mode: z.enum(["demo", "local", "live"]),
    label: z.string().min(1).max(60),
    seededAt: IsoTimeSchema,
    timeZone: TimeZoneSchema,
    currentUserId: IdSchema,
    profiles: withIds(ProfileSchema, "profile"),
    privateProfiles: z.array(PrivateProfileSchema).superRefine(uniqueBy((p) => p.profileId, "private profile")),
    subjects: withIds(SubjectSchema, "subject"),
    chapters: withIds(ChapterSchema, "chapter"),
    exams: withIds(ExamSchema, "exam"),
    classrooms: withIds(ClassroomSchema, "classroom"),
    classroomMembers: withIds(ClassroomMemberSchema, "classroom member").superRefine(uniqueBy(m => m.classroomId + "|" + m.profileId, "classroom membership")),
    teams: withIds(TeamSchema, "team").superRefine(uniqueBy(t => t.projectId, "team project")),
    teamMembers: withIds(TeamMemberSchema, "team member"),
    invitations: withIds(InvitationSchema, "invitation"),
    tasks: withIds(TaskSchema, "task"),
    assignments: z.array(AssignmentSchema).superRefine(uniqueBy((a) => a.taskId, "assignment for task")),
    personalTasks: withIds(PersonalTaskSchema, "personal task"),
    availability: withIds(AvailabilityWindowSchema, "availability window"),
    commitments: withIds(CommitmentSchema, "commitment"),
    routines: withIds(RoutineSchema, "routine").default([]),
    announcements: withIds(AnnouncementSchema, "announcement"),
    events: withIds(CalendarEventSchema, "event"),
    notes: withIds(NoteSchema, "note"),
    opportunities: withIds(OpportunitySchema, "opportunity"),
    notifications: withIds(NotificationSchema, "notification").superRefine(
      uniqueBy((n) => `${n.recipientId}|${n.eventKey}`, "notification event key"),
    ),
    widgets: z.array(WidgetLayoutSchema).max(24).superRefine(uniqueBy((w) => w.widgetId, "widget")).superRefine(uniqueBy(w => w.type, "widget type")),
    bopsSettings: BopsSettingsSchema,
    timers: withIds(TimerSchema, "timer"),
    reminders: withIds(ReminderSchema, "reminder"),
    messages: withIds(MessageSchema, "message").default([]),
    directThreads: withIds(DirectThreadSchema, "direct thread").default([]),
    teamNotes: withIds(TeamNoteSchema, "team note").default([]),
    ideas: withIds(IdeaSchema, "idea").default([]),
  })
  .superRefine((ws, ctx) => {
    if (!ws.profiles.some((p) => p.id === ws.currentUserId)) {
      ctx.addIssue({ code: "custom", message: "currentUserId must refer to a profile", path: ["currentUserId"] });
    }
    const memberships = new Set<string>();
    ws.teamMembers.forEach((m, i) => {
      const key = `${m.teamId}|${m.profileId}`;
      if (memberships.has(key)) ctx.addIssue({ code: "custom", message: "Duplicate team membership", path: ["teamMembers", i] });
      memberships.add(key);
    });
  });
