/**
 * Demo adapter: a bounded synthetic workspace in versioned browser storage. No network, no live records.
 * Every write is validated against the canonical workspace schema before it is stored.
 */
import type { z } from "zod";
import * as S from "@/core/domain/schemas";
import type { CollectionKey, CollectionRecord, Message, MessageScope, WorkspaceSnapshot } from "@/core/domain/types";
import { canUseScope, isTeamMember } from "@/core/domain/collab";
import { parseWith } from "@/core/domain/validation";
import { teamPreview, teamWorkload } from "@/core/workload/app";
import { REMOVABLE_COLLECTIONS, type AdapterError, type LoadedWorkspace, type LoadNotice, type RemovableCollection, type WorkspaceAdapter, type WorkspaceChange } from "../adapter";
import { affectedTeams, bumpRevisions, detectOverloads, type OverloadEvent } from "./plan-effects";
import { canPlanTeam, writeRefusal } from "@/core/domain/permissions";
import { createDemoSeed } from "./seed";
import * as svc from "./services";
import { createMemoryStorage, type KeyValueStorage } from "./storage";

export const DEMO_STORAGE_KEY = "tanin:demo:workspace";

interface StoredEnvelope {
  schemaVersion: number;
  snapshot: unknown;
}

export const RECORD_SCHEMAS: { [K in CollectionKey]: z.ZodType<CollectionRecord<K>> } = {
  profiles: S.ProfileSchema,
  subjects: S.SubjectSchema,
  chapters: S.ChapterSchema,
  exams: S.ExamSchema,
  classrooms: S.ClassroomSchema,
  classroomMembers: S.ClassroomMemberSchema,
  teams: S.TeamSchema,
  teamMembers: S.TeamMemberSchema,
  invitations: S.InvitationSchema,
  tasks: S.TaskSchema,
  personalTasks: S.PersonalTaskSchema,
  availability: S.AvailabilityWindowSchema,
  commitments: S.CommitmentSchema,
  routines: S.RoutineSchema,
  announcements: S.AnnouncementSchema,
  events: S.CalendarEventSchema,
  notes: S.NoteSchema,
  opportunities: S.OpportunitySchema,
  notifications: S.NotificationSchema,
  timers: S.TimerSchema,
  reminders: S.ReminderSchema,
  messages: S.MessageSchema,
  directThreads: S.DirectThreadSchema,
  teamNotes: S.TeamNoteSchema,
  ideas: S.IdeaSchema,
};

export interface DemoAdapterOptions {
  readonly storage?: KeyValueStorage | null;
  readonly now?: () => Date;
  /** Storage key; the student's local workspace uses its own key so it never mixes with the demo. */
  readonly storageKey?: string;
  /** Seed factory. null: no seed, so loading an empty store fails with NOT_FOUND (local workspace before onboarding). */
  readonly seed?: ((now: Date) => WorkspaceSnapshot) | null;
  readonly mode?: "demo" | "local";
}

class NoWorkspaceError extends Error {
  constructor() {
    super("No workspace is saved in this browser yet.");
  }
}

/** Conversations, team notes and ideas are readable by their members only (other collections are already scoped). */
function canRead(ws: WorkspaceSnapshot, collection: CollectionKey, r: Record<string, unknown>): boolean {
  switch (collection) {
    case "messages":
      return canUseScope(ws, r.scope as MessageScope, String(r.scopeId));
    case "directThreads":
      return (r.memberIds as string[]).includes(ws.currentUserId);
    case "teamNotes":
    case "ideas":
      return isTeamMember(ws, String(r.teamId));
    default:
      return true;
  }
}

/** Ownership rule for client-side deletes: the record belongs to the acting user. */
function ownsRecord(ws: WorkspaceSnapshot, collection: RemovableCollection, record: { id: string }): boolean {
  const me = ws.currentUserId;
  const r = record as { ownerId?: string; memberId?: string; subjectId?: string; source?: unknown; sourceAnnouncementId?: string };
  switch (collection) {
    case "availability":
      return r.memberId === me;
    case "chapters":
      return ws.subjects.some((s) => s.id === r.subjectId && s.ownerId === me);
    case "events":
      // Events copied from announcements or tasks follow their source; only personal events can be deleted.
      return r.ownerId === me && r.source === undefined;
    case "exams":
    case "commitments":
      return r.ownerId === me && r.sourceAnnouncementId === undefined;
    default:
      return r.ownerId === me;
  }
}

type AnyRec = { id: string } & Record<string, unknown>;

/** A locked slot keeps its member and start; its end follows the task's duration. */
function withLockLength(task: AnyRec): AnyRec {
  const lock = task.lockedAssignment as { memberId: string; start: string; end: string } | undefined;
  const minutes = task.durationMinutes;
  if (!lock || !S.IsoTimeSchema.safeParse(lock.start).success || !S.PositiveMinutesSchema.safeParse(minutes).success || typeof minutes !== "number") return task;
  return { ...task, lockedAssignment: { ...lock, end: new Date(Date.parse(lock.start) + minutes * 60_000).toISOString() } };
}

/** After a task edit, its current assignment keeps its member and start and takes the task's duration. */
function syncAssignmentLength(ws: WorkspaceSnapshot, taskId: string): WorkspaceSnapshot {
  const task = ws.tasks.find((t) => t.id === taskId);
  if (!task) return ws;
  return {
    ...ws,
    assignments: ws.assignments.map((a) => (a.taskId === taskId ? { ...a, end: new Date(Date.parse(a.start) + task.durationMinutes * 60_000).toISOString() } : a)),
  };
}

/** The given team plus every other team that shares one of these members. */
function teamsSharing(ws: WorkspaceSnapshot, teamId: string, memberIds: readonly string[]): string[] {
  const ids = new Set([teamId]);
  for (const m of ws.teamMembers) if (memberIds.includes(m.profileId)) ids.add(m.teamId);
  return [...ids].sort();
}

export function createDemoAdapter(options: DemoAdapterOptions = {}): WorkspaceAdapter {
  const now = options.now ?? (() => new Date());
  const key = options.storageKey ?? DEMO_STORAGE_KEY;
  const seedFactory = options.seed === undefined ? (d: Date) => createDemoSeed({ now: d }) : options.seed;
  let storage: KeyValueStorage = options.storage ?? createMemoryStorage();
  let persistence: LoadedWorkspace["persistence"] = options.storage ? "local" : "memory";
  let current: WorkspaceSnapshot | null = null;
  let lastStored: string | null = null;
  const listeners = new Set<(c: WorkspaceChange) => void>();

  const emit = (change: WorkspaceChange) => listeners.forEach((l) => l(change));

  function writeThrough(snapshot: WorkspaceSnapshot) {
    const envelope: StoredEnvelope = { schemaVersion: S.WORKSPACE_SCHEMA_VERSION, snapshot };
    lastStored = JSON.stringify(envelope);
    try {
      storage.setItem(key, lastStored);
    } catch {
      // Quota exceeded or storage disabled: keep working in memory and say so via `persistence`.
      storage = createMemoryStorage();
      persistence = "memory";
      storage.setItem(key, lastStored);
    }
  }

  function readStored(): { snapshot: WorkspaceSnapshot | null; notice: LoadNotice } {
    let raw: string | null;
    try {
      raw = storage.getItem(key);
    } catch {
      storage = createMemoryStorage();
      persistence = "memory";
      raw = null;
    }
    if (raw === null) return { snapshot: null, notice: "seeded" };
    if (current && raw === lastStored) return { snapshot: current, notice: "restored" };
    let envelope: StoredEnvelope;
    try {
      envelope = JSON.parse(raw) as StoredEnvelope;
    } catch {
      return { snapshot: null, notice: "reseeded_invalid" };
    }
    if (!envelope || typeof envelope !== "object") return { snapshot: null, notice: "reseeded_invalid" };
    if (envelope.schemaVersion !== S.WORKSPACE_SCHEMA_VERSION) return { snapshot: null, notice: "reseeded_version" };
    const parsed = S.WorkspaceSnapshotSchema.safeParse(envelope.snapshot);
    if (parsed.success) lastStored = raw;
    return parsed.success ? { snapshot: parsed.data, notice: "restored" } : { snapshot: null, notice: "reseeded_invalid" };
  }

  function requireLoaded(): WorkspaceSnapshot {
    if (!current) current = readStored().snapshot ?? seedAndStore();
    return current;
  }

  function seedAndStore(): WorkspaceSnapshot {
    if (!seedFactory) throw new NoWorkspaceError();
    const seed = seedFactory(now());
    writeThrough(seed);
    return seed;
  }

  /** Validate the whole next snapshot (cross-record rules included) before committing it. */
  function commit(next: unknown): { ok: true; value: WorkspaceSnapshot } | { ok: false; error: AdapterError } {
    // Reject a stale tab's write rather than replacing a newer assignment or layout.
    // Browser storage does not provide an atomic cross-tab compare-and-swap.
    if (persistence === "local" && current) {
      try {
        if (storage.getItem(key) !== lastStored) {
          return { ok: false, error: { code: "STALE_REVISION", message: "This workspace changed in another tab. Reload and try again." } };
        }
      } catch { /* writeThrough handles unavailable storage */ }
    }
    const parsed = parseWith(S.WorkspaceSnapshotSchema, next);
    if (!parsed.ok) return { ok: false, error: { code: "VALIDATION", message: "The change is not valid.", details: parsed.errors } };
    current = parsed.value;
    writeThrough(parsed.value);
    return { ok: true, value: parsed.value };
  }

  /**
   * Commit a write that may change planning inputs: bump affected team revisions, detect new overloads
   * (notification in the same validated commit), then emit the overload events after the commit.
   */
  function commitPlanning(
    base: WorkspaceSnapshot,
    next: WorkspaceSnapshot,
    teamIds: readonly string[],
  ): { ok: true; value: WorkspaceSnapshot; overloads: OverloadEvent[] } | { ok: false; error: AdapterError } {
    const bumped = bumpRevisions(next, base, teamIds);
    const { snapshot, events } = detectOverloads(base, bumped, teamIds, now().toISOString());
    const res = commit(snapshot);
    return res.ok ? { ...res, overloads: events } : res;
  }

  const emitOverloads = (events: readonly OverloadEvent[]) =>
    events.forEach((e) => emit({ type: "overload_detected", teamId: e.teamId, revision: e.revision, memberIds: e.memberIds }));

  /** Commit a domain service result (planning side effects included) and emit its change event. */
  function runService<T>(res: svc.ServiceResult<T>, change: WorkspaceChange): { ok: true; value: T } | { ok: false; error: AdapterError } {
    if (!res.ok) {
      if (res.persist) {
        const saved = commit(res.persist);
        if (saved.ok) emit(change);
      }
      return { ok: false, error: res.error };
    }
    const committed = commitPlanning(requireLoaded(), res.next, res.teamIds ?? []);
    if (!committed.ok) return committed;
    emit(change);
    emitOverloads(committed.overloads);
    return { ok: true, value: res.value };
  }

  const teamOfProject = (ws: WorkspaceSnapshot, projectId: string) => ws.teams.find((t) => t.projectId === projectId);

  type AnyRecord = { id: string } & Record<string, unknown>;
  const itemsOf = (ws: WorkspaceSnapshot, k: CollectionKey) => ws[k] as unknown as readonly AnyRecord[];
  const schemaOf = (k: CollectionKey) => RECORD_SCHEMAS[k] as unknown as z.ZodType<AnyRecord>;
  type Out<K extends CollectionKey> = { ok: true; value: CollectionRecord<K> } | { ok: false; error: AdapterError };
  const found = <K extends CollectionKey>(value: AnyRecord): Out<K> => ({ ok: true, value: value as unknown as CollectionRecord<K> });
  const notFound = (k: CollectionKey, id: string): { ok: false; error: AdapterError } => ({
    ok: false,
    error: { code: "NOT_FOUND", message: `No ${k} record with id ${id}.` },
  });

  const adapter: WorkspaceAdapter = {
    mode: options.mode ?? "demo",

    async load() {
      const { snapshot, notice } = readStored();
      if (!snapshot && !seedFactory) return { ok: false, error: { code: "NOT_FOUND", message: "No workspace is saved in this browser yet." } };
      current = snapshot ?? seedAndStore();
      return { ok: true, value: { snapshot: current, notice, persistence } };
    },

    async reset() {
      if (!seedFactory) return { ok: false, error: { code: "FORBIDDEN", message: "Your own workspace has no sample data to restore." } };
      const result = commit(seedFactory(now()));
      if (result.ok) emit({ type: "reset" });
      return result;
    },

    async list<K extends CollectionKey>(collection: K) {
      const ws = requireLoaded();
      return { ok: true, value: itemsOf(ws, collection).filter((r) => canRead(ws, collection, r)) as unknown as readonly CollectionRecord<K>[] };
    },

    async get<K extends CollectionKey>(collection: K, id: string): Promise<Out<K>> {
      const ws = requireLoaded();
      const record = itemsOf(ws, collection).find((r) => r.id === id);
      return record && canRead(ws, collection, record) ? found<K>(record) : notFound(collection, id);
    },

    async create<K extends CollectionKey>(collection: K, record: unknown): Promise<Out<K>> {
      const parsed = parseWith(schemaOf(collection), record);
      if (!parsed.ok) return { ok: false, error: { code: "VALIDATION", message: "The record is not valid.", details: parsed.errors } };
      const ws = requireLoaded();
      const refusal = writeRefusal(ws, collection, null, parsed.value);
      if (refusal) return { ok: false, error: { code: "FORBIDDEN", message: refusal } };
      const items = itemsOf(ws, collection);
      if (items.some((r) => r.id === parsed.value.id)) {
        return { ok: false, error: { code: "DUPLICATE_ID", message: `A record with id ${parsed.value.id} already exists.` } };
      }
      let next = { ...ws, [collection]: [...items, parsed.value] } as WorkspaceSnapshot;
      if (collection === "messages") next = svc.addNotifications(next, svc.messageNotifications(next, parsed.value as unknown as Message)).ws;
      const teams = affectedTeams(next, collection, [parsed.value]);
      const res = commitPlanning(ws, next, teams);
      if (!res.ok) return res;
      emit({ type: "created", collection, id: parsed.value.id });
      emitOverloads(res.overloads);
      return found<K>(parsed.value);
    },

    async update<K extends CollectionKey>(collection: K, id: string, patch: Partial<Omit<CollectionRecord<K>, "id">>): Promise<Out<K>> {
      if (patch && typeof patch === "object" && "id" in patch && (patch as { id: unknown }).id !== id) {
        return { ok: false, error: { code: "VALIDATION", message: "A record's id cannot be changed." } };
      }
      const ws = requireLoaded();
      const items = itemsOf(ws, collection);
      const index = items.findIndex((r) => r.id === id);
      if (index < 0) return notFound(collection, id);
      // A team's revision is owned by the adapter: it only moves forward when planning inputs change.
      const merged = collection === "teams" ? { ...items[index], ...(patch as object), id, revision: items[index]!.revision } : { ...items[index], ...(patch as object), id };
      let candidate: AnyRecord = merged as AnyRecord;
      // A lock fixes who does a task and when it starts; its length always follows the task's current duration.
      if (collection === "tasks") candidate = withLockLength(candidate);
      const parsed = parseWith(schemaOf(collection), candidate);
      if (!parsed.ok) return { ok: false, error: { code: "VALIDATION", message: "The change is not valid.", details: parsed.errors } };
      const refusal = writeRefusal(ws, collection, items[index]!, parsed.value);
      if (refusal) return { ok: false, error: { code: "FORBIDDEN", message: refusal } };
      let next = { ...ws, [collection]: items.map((r, i) => (i === index ? parsed.value : r)) } as WorkspaceSnapshot;
      if (collection === "tasks") next = syncAssignmentLength(next, id);
      // Old and new versions both count: moving a window between members touches both members' teams.
      const teams = [...new Set([...affectedTeams(ws, collection, [items[index]!]), ...affectedTeams(next, collection, [parsed.value])])].sort();
      if (collection === "tasks") {
        // Editing duration or completing/reopening work changes other projects' blocked windows.
        const old = ws.tasks.find(t => t.id === id)!;
        const updated = next.tasks.find(t => t.id === id)!;
        if (old.durationMinutes !== updated.durationMinutes || old.status !== updated.status) {
          const owner = ws.assignments.find(a => a.taskId === id)?.memberId ?? old.lockedAssignment?.memberId;
          if (owner) for (const m of ws.teamMembers) if (m.profileId === owner && !teams.includes(m.teamId)) teams.push(m.teamId);
        }
      }
      const res = commitPlanning(ws, next, teams);
      if (!res.ok) return res;
      emit({ type: "updated", collection, id });
      emitOverloads(res.overloads);
      const stored = itemsOf(res.value, collection).find((r) => r.id === id)!;
      return found<K>(stored);
    },

    async remove(collection, id) {
      if (!(REMOVABLE_COLLECTIONS as readonly string[]).includes(collection)) {
        return { ok: false, error: { code: "FORBIDDEN", message: "Only your own personal records can be deleted here." } };
      }
      const ws = requireLoaded();
      const items = itemsOf(ws, collection);
      const record = items.find((r) => r.id === id);
      if (!record) return notFound(collection, id);
      if (!ownsRecord(ws, collection, record)) {
        return { ok: false, error: { code: "FORBIDDEN", message: "You can only delete your own records." } };
      }
      const next = { ...ws, [collection]: items.filter((r) => r.id !== id) } as WorkspaceSnapshot;
      const res = commitPlanning(ws, next, affectedTeams(ws, collection, [record]));
      if (!res.ok) return res;
      emit({ type: "removed", collection, id });
      emitOverloads(res.overloads);
      return { ok: true, value: { id } };
    },

    async updateSettings(patch) {
      const ws = requireLoaded();
      if (Object.keys(patch).some(k => k !== "widgets" && k !== "bopsSettings")) {
        return { ok: false, error: { code: "FORBIDDEN", message: "Only widget and BOPS preferences can change here." } };
      }
      const res = commit({ ...ws, ...patch });
      if (res.ok) emit({ type: "settings" });
      return res;
    },

    async respondToInvitation(invitationId, response) {
      return runService(svc.respondToInvitation(requireLoaded(), invitationId, response, now().getTime()), { type: "invitation", id: invitationId });
    },

    async sendInvitation(input) {
      return runService(svc.sendInvitation(requireLoaded(), input, now().getTime()), { type: "invitation" });
    },

    async cancelInvitation(invitationId) {
      return runService(svc.cancelInvitation(requireLoaded(), invitationId), { type: "invitation", id: invitationId });
    },

    async createTeam(input) {
      return runService(svc.createTeam(requireLoaded(), input, now().getTime()), { type: "created", collection: "teams" });
    },

    async submitAnnouncement(input) {
      return runService(svc.submitAnnouncement(requireLoaded(), input, now().getTime()), { type: "announcement" });
    },

    async reviewAnnouncement(announcementId, review) {
      return runService(svc.reviewAnnouncement(requireLoaded(), announcementId, review, now().getTime()), { type: "announcement", id: announcementId });
    },

    async processDue() {
      const ws = requireLoaded();
      const { next, added } = svc.processDue(ws, now().getTime());
      if (next === ws) return { ok: true, value: [] };
      const res = commit(next);
      if (!res.ok) return res;
      if (added.length) emit({ type: "notified" });
      else emit({ type: "updated", collection: "timers" });
      return { ok: true, value: added };
    },

    async switchDemoUser(profileId) {
      const ws = requireLoaded();
      if (ws.mode !== "demo" || options.mode === "local") return { ok: false, error: { code: "FORBIDDEN", message: "Switching sample users is only available in the demo." } };
      if (!ws.profiles.some((p) => p.id === profileId)) return notFound("profiles", profileId);
      const res = commit({ ...ws, currentUserId: profileId });
      if (!res.ok) return res;
      emit({ type: "user_switched", id: profileId });
      return res;
    },

    async previewPlan(teamId, scenario) {
      const ws = requireLoaded();
      if (!ws.teams.some((t) => t.id === teamId)) return notFound("teams", teamId);
      if (!isTeamMember(ws, teamId)) return { ok: false, error: { code: "FORBIDDEN", message: "Only team members can preview a plan." } };
      const res = teamPreview(ws, teamId, now().toISOString(), scenario);
      if (!res.ok) return { ok: false, error: { code: "VALIDATION", message: "This team cannot be planned right now.", details: res.errors } };
      return { ok: true, value: res.value };
    },

    async applyPlan(teamId, expectedRevision, options) {
      const ws = requireLoaded();
      const team = ws.teams.find((t) => t.id === teamId);
      if (!team) return notFound("teams", teamId);
      if (!canPlanTeam(ws, teamId)) return { ok: false, error: { code: "FORBIDDEN", message: "Only the team owner or a manager can apply a plan." } };
      if (team.revision !== expectedRevision) {
        return { ok: false, error: { code: "STALE_REVISION", message: `The team changed since this preview (revision ${team.revision}, not ${expectedRevision}). Preview again.` } };
      }
      // Recalculate on current data: a what-if scenario is never applied.
      const preview = teamPreview(ws, teamId, now().toISOString());
      if (!preview.ok) return { ok: false, error: { code: "VALIDATION", message: "This team cannot be planned right now.", details: preview.errors } };
      const { result } = preview.value;
      if (!result.canApply) {
        return {
          ok: false,
          error: {
            code: "CONFLICT",
            message: result.conflicts.map((c) => c.message).join(" ") || "The plan conflicts with fixed assignments.",
            details: result.conflicts.map((c) => ({ code: c.code, path: `tasks.${c.taskIds.join(",")}`, message: c.message })),
          },
        };
      }
      if (result.unassigned.length > 0 && !options.acknowledgeUnassigned) {
        return {
          ok: false,
          error: { code: "NEEDS_ACKNOWLEDGEMENT", message: `${result.unassigned.length} task(s) would stay unassigned. Confirm that you accept a partial plan.` },
        };
      }
      // Completed tasks and other projects keep their records; open tasks of this project take the new plan.
      const projectOpen = new Set(ws.tasks.filter((t) => t.projectId === team.projectId && t.status !== "done").map((t) => t.id));
      const assignments = [
        ...ws.assignments.filter((a) => !projectOpen.has(a.taskId)),
        ...result.assignments.filter((a) => projectOpen.has(a.taskId)),
      ];
      const nowIso = now().toISOString();
      const revision = team.revision + 1;
      const eventKey = `plan_applied:${teamId}:r${revision}`;
      const isMember = ws.teamMembers.some((m) => m.teamId === teamId && m.profileId === ws.currentUserId);
      const scheduled = result.assignments.filter((a) => projectOpen.has(a.taskId)).length;
      const notifications = isMember
        ? [
            ...ws.notifications,
            {
              id: `ntf-plan-${teamId}-r${revision}`,
              recipientId: ws.currentUserId,
              eventType: "plan_applied" as const,
              eventKey,
              entityId: teamId,
              message: `${team.name}: new plan applied. ${scheduled} task(s) scheduled${result.unassigned.length ? `, ${result.unassigned.length} still unassigned` : ""}.`.slice(0, 300),
              createdAt: nowIso,
            },
          ]
        : ws.notifications;
      const members = ws.teamMembers.filter((m) => m.teamId === teamId).map((m) => m.profileId);
      const res = commitPlanning(ws, { ...ws, assignments, notifications }, teamsSharing(ws, teamId, members));
      if (!res.ok) return res;
      emit({ type: "plan_applied", teamId, revision });
      emitOverloads(res.overloads);
      return { ok: true, value: res.value };
    },

    async setAssignment(taskId, assignment, expectedRevision) {
      const ws = requireLoaded();
      const task = ws.tasks.find((t) => t.id === taskId);
      if (!task) return notFound("tasks", taskId);
      const team = teamOfProject(ws, task.projectId);
      if (!team) return { ok: false, error: { code: "NOT_FOUND", message: `No team plans the project of task ${taskId}.` } };
      if (team.revision !== expectedRevision) {
        return { ok: false, error: { code: "STALE_REVISION", message: `The team changed (revision ${team.revision}, not ${expectedRevision}). Reload and try again.` } };
      }
      if (!canPlanTeam(ws, team.id)) return { ok: false, error: { code: "FORBIDDEN", message: "Only the team owner or a manager can move or lock tasks." } };
      if (task.status === "done") return { ok: false, error: { code: "CONFLICT", message: "A completed task keeps its record and cannot be reassigned." } };
      const others = ws.assignments.filter((a) => a.taskId !== taskId);
      const { lockedAssignment: _drop, ...unlocked } = task;
      let assignments = others;
      let nextTask: typeof task = unlocked;
      const previousMember = ws.assignments.find((a) => a.taskId === taskId)?.memberId;
      if (assignment) {
        if (!isTeamMember(ws, team.id, assignment.memberId) || !S.IsoTimeSchema.safeParse(assignment.start).success) {
          return { ok: false, error: { code: "VALIDATION", message: "Choose an accepted team member and a valid start time." } };
        }
        // The slot's length comes from the task, never from the caller.
        const end = new Date(Date.parse(assignment.start) + task.durationMinutes * 60_000).toISOString();
        const slot = { memberId: assignment.memberId, start: assignment.start, end };
        assignments = [...others, { taskId, ...slot, locked: assignment.locked, reasonCodes: [assignment.locked ? "MANUAL_LOCK" : "MANUAL_OVERRIDE"] }];
        if (assignment.locked) nextTask = { ...unlocked, lockedAssignment: slot };
      }
      const next = { ...ws, assignments, tasks: ws.tasks.map((t) => (t.id === taskId ? nextTask : t)) };
      // The member's other teams plan around this slot too, so their previews are now stale.
      const touched = [previousMember, assignment?.memberId].filter((m): m is string => Boolean(m));
      const res = commitPlanning(ws, next, teamsSharing(ws, team.id, touched));
      if (!res.ok) return res;
      const revision = res.value.teams.find((t) => t.id === team.id)!.revision;
      emit({ type: "assignment", teamId: team.id, id: taskId, revision });
      emitOverloads(res.overloads);
      const wl = teamWorkload(res.value, team.id, now().toISOString());
      const violations = wl.ok
        ? wl.value.violations.filter((v) => v.taskId === taskId || (assignment !== null && v.memberId === assignment.memberId && v.taskId === undefined))
        : [];
      return { ok: true, value: { snapshot: res.value, violations } };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return answerMissingWorkspace(adapter);
}

/**
 * A local workspace that was never created makes requireLoaded throw. Turn that into a NOT_FOUND response on every
 * async method, so background calls (the due check after each load) never reject with an uncaught error.
 */
function answerMissingWorkspace(adapter: WorkspaceAdapter): WorkspaceAdapter {
  const missing = { ok: false as const, error: { code: "NOT_FOUND" as const, message: "No workspace is saved in this browser yet." } };
  const wrapped: Record<string, unknown> = { ...adapter };
  for (const [name, value] of Object.entries(adapter)) {
    if (typeof value !== "function" || name === "subscribe") continue;
    wrapped[name] = async (...args: unknown[]) => {
      try {
        return await (value as (...a: unknown[]) => unknown)(...args);
      } catch (e) {
        if (e instanceof NoWorkspaceError) return missing;
        throw e;
      }
    };
  }
  return wrapped as unknown as WorkspaceAdapter;
}
