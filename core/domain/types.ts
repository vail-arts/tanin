/** Canonical domain types, inferred once from ./schemas. Import types from here, validators from ./schemas. */
import type { z } from "zod";
import type * as S from "./schemas";

export type ID = string;
export type ISOTime = string;
export type SkillLevel = z.infer<typeof S.SkillLevelSchema>;
export type TaskPriority = z.infer<typeof S.TaskPrioritySchema>;
export type TaskStatus = z.infer<typeof S.TaskStatusSchema>;
export type InvitationStatus = z.infer<typeof S.InvitationStatusSchema>;
export type MembershipRole = z.infer<typeof S.MembershipRoleSchema>;
export type TimeWindow = z.infer<typeof S.TimeWindowSchema>;
export type Skill = z.infer<typeof S.SkillSchema>;
export type SkillRequirement = z.infer<typeof S.SkillRequirementSchema>;
export type Profile = z.infer<typeof S.ProfileSchema>;
export type PrivateProfile = z.infer<typeof S.PrivateProfileSchema>;
export type Team = z.infer<typeof S.TeamSchema>;
export type TeamMember = z.infer<typeof S.TeamMemberSchema>;
export type Task = z.infer<typeof S.TaskSchema>;
export type PlanningMember = z.infer<typeof S.PlanningMemberSchema>;
export type Assignment = z.infer<typeof S.AssignmentSchema>;
export type PlanRequest = z.infer<typeof S.PlanRequestSchema>;
export type WorkloadMetric = z.infer<typeof S.WorkloadMetricSchema>;
export type PlanResult = z.infer<typeof S.PlanResultSchema>;
export type Invitation = z.infer<typeof S.InvitationSchema>;
export type Classroom = z.infer<typeof S.ClassroomSchema>;
export type ClassroomMember = z.infer<typeof S.ClassroomMemberSchema>;
export type Announcement = z.infer<typeof S.AnnouncementSchema>;
export type Subject = z.infer<typeof S.SubjectSchema>;
export type Chapter = z.infer<typeof S.ChapterSchema>;
export type Exam = z.infer<typeof S.ExamSchema>;
export type AvailabilityWindow = z.infer<typeof S.AvailabilityWindowSchema>;
export type Commitment = z.infer<typeof S.CommitmentSchema>;
export type Routine = z.infer<typeof S.RoutineSchema>;
export type Message = z.infer<typeof S.MessageSchema>;
export type MessageScope = Message["scope"];
export type DirectThread = z.infer<typeof S.DirectThreadSchema>;
export type TeamNote = z.infer<typeof S.TeamNoteSchema>;
export type Idea = z.infer<typeof S.IdeaSchema>;
export type PersonalTask = z.infer<typeof S.PersonalTaskSchema>;
export type CalendarEvent = z.infer<typeof S.CalendarEventSchema>;
export type Note = z.infer<typeof S.NoteSchema>;
export type Opportunity = z.infer<typeof S.OpportunitySchema>;
export type NotificationEventType = z.infer<typeof S.NotificationEventTypeSchema>;
export type Notification = z.infer<typeof S.NotificationSchema>;
export type BopsSettings = z.infer<typeof S.BopsSettingsSchema>;
export type Timer = z.infer<typeof S.TimerSchema>;
export type Reminder = z.infer<typeof S.ReminderSchema>;
export type WidgetType = (typeof S.WIDGET_TYPES)[number];
export type WidgetLayout = z.infer<typeof S.WidgetLayoutSchema>;
export type CommandAction = z.infer<typeof S.CommandActionSchema>;
export type CommandResult = z.infer<typeof S.CommandResultSchema>;
export type WorkspaceSnapshot = z.infer<typeof S.WorkspaceSnapshotSchema>;

/** Collections of a workspace whose records are keyed by `id` (used by the adapter's generic CRUD). */
export type CollectionKey = {
  [K in keyof WorkspaceSnapshot]: WorkspaceSnapshot[K] extends readonly (infer R)[] ? (R extends { id: string } ? K : never) : never;
}[keyof WorkspaceSnapshot];

export type CollectionRecord<K extends CollectionKey> = WorkspaceSnapshot[K] extends readonly (infer R)[] ? R : never;

/** demo: synthetic sample workspace. local: the student's own workspace saved in this browser only. live: server mode (not configured). */
export type AppMode = "demo" | "local" | "live";
