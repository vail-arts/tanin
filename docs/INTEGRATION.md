# Shared contracts and module integration — TANIN by TANENT

## Contract authority
Define canonical types and runtime validators once under core/domain. Names below specify minimum required shapes. Claude and Codex should align with these shapes before implementing, not create duplicate frontend-only mock data types. Use ISO timestamp strings including offset or UTC Z, positive integer minutes, explicit stable IDs. Optional fields are optional everywhere. Validate data at entry points; use internal readonly data and update immutably. Type shape can be refined without breaking consumers by explicit versioning and test updates.

```ts
type ID = string;
type ISOTime = string;
type SkillLevel = 1|2|3|4|5;
type TaskPriority = 1|2|3;
type TimeWindow = { start: ISOTime; end: ISOTime };
type Skill = { id: ID; name: string; level: SkillLevel };
type SkillRequirement = { skillId: ID; minimum: SkillLevel };
type TaskStatus = 'todo'|'in_progress'|'done';
type InvitationStatus = 'pending'|'accepted'|'declined'|'expired'|'cancelled';
type MembershipRole = 'owner'|'manager'|'member';

interface Profile {
 id: ID; displayName: string; avatarUrl?: string;
 classLevel?: 11|12; stream?: string; schoolId?: ID;
 section?: string; timezone: string; subjects: string[];
 skills: Skill[]; interests: string[];
 // private fields are kept in a separate private profile/table.
}
interface Team {
 id: ID; projectId: ID; name: string;
 dueAt: ISOTime; scope: 'classroom'|'private'; revision: number;
}
interface PlanningMember {
 id: ID; role: MembershipRole; skills: Skill[];
 availableWindows: TimeWindow[];
 blockedWindows: TimeWindow[]; // no sensitive labels
}
interface Task {
 id: ID; projectId: ID; title: string; durationMinutes: number;
 dueAt: ISOTime; priority: TaskPriority; requiredSkills: SkillRequirement[];
 dependencyIds: ID[]; status: TaskStatus; completedAt?: ISOTime;
 lockedAssignment?: { memberId: ID; start: ISOTime; end: ISOTime };
}
interface Assignment {
 taskId: ID; memberId: ID; start: ISOTime; end: ISOTime;
 score?: number; locked: boolean; reasonCodes: string[];
 evidence?: { requiredSkillsMatched: number; skillScore: number;
   projectedUtilisation: number; slackScore: number };
}
interface PlanRequest {
 projectId: ID; revision: number; projectDueAt: ISOTime;
 horizon: TimeWindow; members: PlanningMember[]; tasks: Task[];
}
interface WorkloadMetric {
 memberId: ID; capacityMinutes: number; assignedMinutes: number;
 utilisationPercent: number|null; overloadMinutes: number;
}
interface PlanResult {
 projectId: ID; requestRevision: number; algorithmVersion: string;
 assignments: Assignment[];
 unassigned: { taskId: ID; reasonCodes: string[] }[];
 conflicts: { code: string; taskIds: ID[]; memberIds: ID[]; message: string }[];
 metrics: WorkloadMetric[];
 canApply: boolean;
}
```

Current/before metrics use the same workload calculation with persisted manual assignments; preserve current assignment separately from locked constraint (manual nonlocked assignments can move). If current choices violate constraints, report violations; preview can resolve or mark them. preview response includes currentMetrics, plan result and changed tasks by stable ID; use reason codes consistently. Invalid input yields discriminated Result<{...}, ValidationError[]> or equivalent, not partial fabricated results. canApply is false for invalid input/fixed conflicts; a feasible PARTIAL plan may only be applied after explicit acknowledgement of remaining unassigned tasks. Never make an infeasible whole project look successful.

## Other contracts
- Announcement { id, classroomId, authorId, kind, title, optional event time, verification: 'student_submitted'|'teacher_confirmed', status: 'active'|'changed'|'cancelled', sourceUrl?, createdAt, updatedAt }.
- Invitation { id, teamId, senderId, recipientId, purpose, createdAt, expiresAt, status }. Authoritative live expiry exactly createdAt+12 hours.
- Notification { id, recipientId, eventType, entityId, message, createdAt, readAt?, optional delivery state }. Dedup via recipient + event key.
- Chapter { id, subjectId, title, status }; exam { id, subjectId, dueAt? (if tentative date unknown), title, verification/status }. Don't transform tentative date into false confirmed facts.
- BOPS settings: appearance/color/accessory/size/motion/theme/position/voice preferences; position normalized relative to available viewport; persist and constrain.
- Timer { id, startedAt, optional targetDurationMs, elapsedBeforePauseMs, state, runningSince? }; elapsed computed from timestamps; pause/resume consistent.
- WidgetLayout { widgetId, type, position/order, gridSpan, collapsed, settings }; validate allowed widget types and clamp layout.
- Command result { kind, message, data?, actions: { label, route? or actionId?, payload? }[], errorCode? }. No arbitrary URL/HTML injection; deep links route through safe app destinations.

## Module API
Pure engine module exports validateRequest, calculatePlan, computeWorkload; no browser, database or animation imports. Workload stage can be tested with plain fixtures. Domain layer has timestamps helper and generic validation. Feature UI calls application services; only adapters know persistence details.
Demo adapter: get/save data for bounded synthetic workspace, versioned client storage, reset seed; no live network mutation. Live adapter: permission-checked queries/actions and row policies. Same interface for list/get/create/update + invite response, estimate/preview/apply, event reads, notes/timer settings. Don't pass a demo or live boolean into security decisions from untrusted client; explicitly separate routes or server auth.
- previewPlan(request) pure simulation, app can show local calculations on sanitised input.
- applyPlan(projectId, expectedRevision, proposed operations/parameters): backend recomputes or fully validates against authoritative data, atomic update with revision, failure on concurrent changes. Client must not grant authority by manipulating canApply.
- handleCommand(textOrStructuredCommand, context): parse; permission-check; read/calculate/draft; use app actions for mutation; return structured results.
- subscribeToEvents()/getNotifications: view model refresh; local events in demo, authorised live events after committed changes. Idempotent event keys avoid repeat notifications.

## Routes (choose consistent Next app routing)
Entry /, /onboarding, /demo (isolated demo shell), workspace routes Home, Planner, Teams, Teams/[id], Classroom/[id], Calendar, People, Opportunities, Settings; optional /notifications and /profile. Demo and live navigation must stay in its own namespace (e.g. /demo/teams/... vs /app/teams/...). Deep link helper resolves entity type and ID, uses encoded parameters, returns not-found state and back route for inaccessible/deleted entities. No account required for demo.
 
## Integration sequence
1. Confirm types + sample fixture in foundation. No duplicate clients or artificial buttons.
2. Engine unit tested against fixture, export stable contract.
3. UI consumes fixture adapter; connect forms to state, workload preview/actions to engine, then live adapter if implemented.
4. BOPS subscribes to UI-approved domain events and sends supported actions through same service, not raw database mutation.
5. Auth/permissions server side, tests for direct unauthorised API access. Email/push adapters behind explicit feature flags; each reports sent/failed/unsupported/disabled honestly.
6. Integrate and test in the same local TANIN project, one lockfile, no incompatible copies. Exchange numbered source ZIP checkpoints with changed-module lists. Do not create a repository before final teammate handoff. Document changes to interfaces before next handoff.
