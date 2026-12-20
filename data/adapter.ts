/**
 * Persistence boundary. Feature UI talks to a WorkspaceAdapter; only adapters know storage details.
 * Demo and live implementations share this interface (docs/INTEGRATION.md "Module API").
 * Security decisions are never made from a client-side mode flag: live authority lives on the server.
 */
import type { AdapterResult, ValidationError } from "@/core/domain/result";
import type { Announcement, AppMode, CollectionKey, CollectionRecord, Invitation, Notification, Team, WorkspaceSnapshot } from "@/core/domain/types";
import type { AnnouncementInput, AnnouncementReview } from "./demo/services";
import type { TeamPreview, WhatIf } from "@/core/workload/app";
import type { Violation } from "@/core/workload/evaluate";

export type AdapterErrorCode =
  | "NOT_FOUND"
  | "VALIDATION"
  | "DUPLICATE_ID"
  | "NOT_IMPLEMENTED"
  | "LIVE_UNAVAILABLE"
  | "STORAGE"
  | "STALE_REVISION"
  | "FORBIDDEN"
  /** The plan or override clashes with fixed records (locks, completed tasks). */
  | "CONFLICT"
  /** A partial plan was applied without acknowledging its unassigned tasks. */
  | "NEEDS_ACKNOWLEDGEMENT"
  /** The invitation's 12-hour window has passed. */
  | "EXPIRED";

export interface AdapterError {
  readonly code: AdapterErrorCode;
  readonly message: string;
  readonly details?: readonly ValidationError[];
}

export type AdapterResponse<T> = Promise<AdapterResult<T, AdapterError>>;

export type LoadNotice = "seeded" | "restored" | "reseeded_invalid" | "reseeded_version";

export interface LoadedWorkspace {
  readonly snapshot: WorkspaceSnapshot;
  readonly notice: LoadNotice;
  /** "memory" means changes last only for this tab (browser storage unavailable). */
  readonly persistence: "local" | "memory" | "server";
}

/**
 * Preview contract: currentMetrics, the engine PlanResult and changed task ids (INTEGRATION.md), plus
 * before/after stats, the change list, per-candidate diagnostics and whether applying needs acknowledgement.
 */
export type PlanPreview = TeamPreview;

/** Preview-only adjustments; never written. */
export type WhatIfScenario = WhatIf;

/** Manual override of one task's slot. `locked: true` also writes the task's lockedAssignment constraint. */
export interface ManualAssignment {
  readonly memberId: string;
  readonly start: string;
  readonly end: string;
  readonly locked: boolean;
}

export interface OverrideResult {
  readonly snapshot: WorkspaceSnapshot;
  /** Constraint violations that involve the overridden task or its member, reported rather than hidden. */
  readonly violations: readonly Violation[];
}

export interface WorkspaceChange {
  readonly type: "created" | "updated" | "removed" | "reset" | "settings" | "plan_applied" | "assignment" | "overload_detected" | "invitation" | "announcement" | "user_switched" | "notified";
  readonly collection?: CollectionKey;
  readonly id?: string;
  /** Team whose plan or workload the change concerns (plan_applied, assignment, overload_detected). */
  readonly teamId?: string;
  /** The team's planning revision after the change. */
  readonly revision?: number;
  /** overload_detected: members whose assigned minutes exceed their capacity. */
  readonly memberIds?: readonly string[];
}

/** Personal collections a user may delete their own records from. Shared records (teams, tasks, announcements) are never deleted from the client. */
export const REMOVABLE_COLLECTIONS = ["personalTasks", "notes", "commitments", "reminders", "opportunities", "chapters", "exams", "availability", "events", "timers", "routines"] as const;
export type RemovableCollection = (typeof REMOVABLE_COLLECTIONS)[number];

/** Owner-scoped singleton settings that are not id-keyed collections. */
export type SettingsPatch = Partial<Pick<WorkspaceSnapshot, "widgets" | "bopsSettings">>;

export interface WorkspaceAdapter {
  readonly mode: AppMode;
  load(): AdapterResponse<LoadedWorkspace>;
  /** Demo only: restore the seed and clear generated notifications. */
  reset(): AdapterResponse<WorkspaceSnapshot>;
  list<K extends CollectionKey>(collection: K): AdapterResponse<readonly CollectionRecord<K>[]>;
  get<K extends CollectionKey>(collection: K, id: string): AdapterResponse<CollectionRecord<K>>;
  create<K extends CollectionKey>(collection: K, record: unknown): AdapterResponse<CollectionRecord<K>>;
  update<K extends CollectionKey>(
    collection: K,
    id: string,
    patch: Partial<Omit<CollectionRecord<K>, "id">>,
  ): AdapterResponse<CollectionRecord<K>>;
  /** Delete one of the current user's own records from a personal collection (see REMOVABLE_COLLECTIONS). */
  remove(collection: RemovableCollection, id: string): AdapterResponse<{ readonly id: string }>;
  updateSettings(patch: SettingsPatch): AdapterResponse<WorkspaceSnapshot>;
  /** Invitation response with server-time expiry and recipient checks (Phase 3 demo / Phase 5 live). */
  respondToInvitation(invitationId: string, response: "accepted" | "declined"): AdapterResponse<Invitation>;
  /** Pure simulation: no writes. */
  previewPlan(teamId: string, scenario?: WhatIfScenario): AdapterResponse<PlanPreview>;
  /**
   * Revision-checked apply. Recalculates on current data (scenarios are never applied), refuses fixed
   * conflicts (CONFLICT), and refuses a partial plan unless acknowledgeUnassigned is true.
   */
  applyPlan(
    teamId: string,
    expectedRevision: number,
    options: { readonly acknowledgeUnassigned: boolean },
  ): AdapterResponse<WorkspaceSnapshot>;
  /** Manual assignment, lock or clear (null) for one open task; revision-checked. */
  setAssignment(taskId: string, assignment: ManualAssignment | null, expectedRevision: number): AdapterResponse<OverrideResult>;
  sendInvitation(input: { readonly teamId: string; readonly recipientId: string; readonly purpose: string }): AdapterResponse<Invitation>;
  cancelInvitation(invitationId: string): AdapterResponse<Invitation>;
  createTeam(input: { readonly name: string; readonly purpose?: string; readonly dueAt: string }): AdapterResponse<Team>;
  submitAnnouncement(input: AnnouncementInput): AdapterResponse<Announcement>;
  /** Teacher of the announcement's classroom only. */
  reviewAnnouncement(announcementId: string, review: AnnouncementReview): AdapterResponse<Announcement>;
  /** Deliver due reminders, finished timers, upcoming exams and due tasks as in-app notifications (idempotent). */
  processDue(): AdapterResponse<readonly Notification[]>;
  /** Demo only: act as another sample person (clearly labelled in the UI). Live mode refuses. */
  switchDemoUser(profileId: string): AdapterResponse<WorkspaceSnapshot>;
  subscribe(listener: (change: WorkspaceChange) => void): () => void;
}
