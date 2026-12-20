# TANIN interface summary (Phase 1 foundation)

TANIN by TANENT. Source checkpoint 01, 19 December 2026. This file lists what Phase 1 actually defines, which parts are
implemented and which are interface-only, and every place the code refines the minimum shapes in INTEGRATION.md.
Later phases should change interfaces only through review, and record the change here.

## Module map

| Path | Contents | Status |
|---|---|---|
| `core/domain/schemas.ts` | Zod runtime validators for every contract in INTEGRATION.md plus the demo workspace snapshot | Implemented, tested |
| `core/domain/types.ts` | Types inferred once from the schemas (`Task`, `PlanRequest`, `PlanResult`, `Invitation`, ...) | Implemented |
| `core/domain/result.ts`, `validation.ts` | `Result<T, ValidationError>` and `parseWith(schema, input)` mapping Zod issues to `{ code, path, message }` | Implemented, tested |
| `core/domain/time.ts` | ISO instant check, half-open overlap, minutes, zone-aware wall-clock to UTC (DST gap moves forward), display formatting | Implemented, tested |
| `core/domain/urls.ts` | `isSafeInternalPath`, `isSafeExternalUrl` (https only, no credentials, no protocol-relative paths) | Implemented, tested |
| `core/domain/invitations.ts` | `effectiveInvitationStatus(inv, nowMs)`: pending becomes expired at exactly `expiresAt` | Implemented, tested |
| `core/domain/planning.ts` | `toPlanRequest(workspace, teamId, nowIso)`: accepted members only, commitments become bare `{start, end}` | Implemented, tested |
| `core/domain/selectors.ts` | Read-only views: `todayItems`, `nextDeadline`, `agenda`, `myTeams`, `teamOverview`, `chapterProgress` | Implemented, tested |
| `core/workload/index.ts` | `validateRequest`, `calculatePlan`, `computeWorkload`, reason codes, proposed weights | **Interface only.** `validateRequest` is schema-level; the other two return `NOT_IMPLEMENTED` |
| `core/commands/index.ts` | BOPS intent registry (18 intents from BOPS_SPEC.md), `handleCommand` | **Interface only.** Returns an `unsupported` result with `NOT_IMPLEMENTED` |
| `core/notifications/index.ts` | Notification types, channel availability (in-app only; push and email not configured) | Types only |
| `core/routes.ts` | Route map with separate `/demo` and `/app` namespaces, nav order, `resolveDeepLink` with not-found + back route | Implemented, tested |
| `core/theme.ts` | `resolveTheme`, `msUntilNextThemeBoundary`, `themeBootScript` (same function inlined before first paint) | Implemented, tested |
| `data/adapter.ts` | `WorkspaceAdapter` interface shared by demo and live | Defined |
| `data/demo/*` | Seed (relative dates), versioned local storage adapter with full-snapshot validation, memory fallback | Implemented, tested. `respondToInvitation`, `previewPlan`, `applyPlan` return `NOT_IMPLEMENTED` |
| `data/live/adapter.ts` | Live placeholder: every call returns `LIVE_UNAVAILABLE` | Placeholder (Phase 5) |
| `features/bops/types.ts` | BOPS state and event types, event priority order | Types only (Phase 4) |
| `features/*` | Client views per section, app shell, theme and workspace providers | Implemented (read views + listed actions) |

## Engine contract (for Phase 2)

```ts
validateRequest(input: unknown): Result<PlanRequest, ValidationError>        // schema shape only today
calculatePlan(input: unknown): Result<PlanResult, ValidationError>           // NOT_IMPLEMENTED
computeWorkload(input: unknown): Result<readonly WorkloadMetric[], ValidationError> // NOT_IMPLEMENTED
ALGORITHM_VERSION = "0.0.0-interface"; ENGINE_STATUS = { implemented: false, plannedPhase: 2 }
UNASSIGNED_REASON_CODES = NO_ELIGIBLE_MEMBER | SKILL_GAP | NO_CONTIGUOUS_SLOT | DEADLINE_CONFLICT | BLOCKED_DEPENDENCY | LOCK_CONFLICT | NO_CAPACITY
SCORE_WEIGHTS = { skill: 0.45, balance: 0.35, slack: 0.20 } // proposed, not evaluated
```

Phase 2 still owns: referential validation (unique IDs, missing deps, cycles, unknown members, duplicate fixed assignments),
capacity (merge, clip, subtract blocked union), scheduling, metrics, conflicts and the baseline comparison. The three
fixtures in `docs/WORKLOAD_FIXTURES.json` already pass `PlanRequestSchema` (tested), so Phase 2 can load them directly.
`tests/workload-interface.test.ts` asserts the not-implemented status and must be replaced when the engine lands.

## Adapter contract

```ts
interface WorkspaceAdapter {
  mode: "demo" | "live";
  load(): { snapshot, notice: "seeded" | "restored" | "reseeded_invalid" | "reseeded_version", persistence: "local" | "memory" | "server" }
  reset(); list(collection); get(collection, id); create(collection, record); update(collection, id, patch); updateSettings(patch)
  respondToInvitation(invitationId, "accepted" | "declined")
  previewPlan(teamId, scenario?: { unavailableMemberIds?, projectDueAt? })   // pure simulation, no writes
  applyPlan(teamId, expectedRevision, { acknowledgeUnassigned })
  subscribe(listener): unsubscribe
}
```

All results are `{ ok: true, value } | { ok: false, error: { code, message, details? } }` with codes
`NOT_FOUND | VALIDATION | DUPLICATE_ID | NOT_IMPLEMENTED | LIVE_UNAVAILABLE | STORAGE | STALE_REVISION | FORBIDDEN`.
Every demo write validates the record and then the whole next snapshot before storing it; an id cannot be changed.

## Refinements to INTEGRATION.md minimum shapes (additive, please review)

| Area | Refinement | Reason |
|---|---|---|
| IDs | Non-empty, max 128, characters `A-Z a-z 0-9 _ - . :` | Safe in URLs and storage keys |
| Durations | Positive integer minutes, capped at 7 days (10080) | Rejects absurd input; MVP has no task splitting |
| Team | Optional `purpose`, `classroomId` | UI shows project purpose; classroom-linked projects |
| TeamMember | New record `{ id, teamId, profileId, role, joinedAt }` | INTEGRATION.md has roles but no membership record |
| Task | `completedAt` only allowed when `status` is `done`; self-dependency rejected | Basic consistency at schema level |
| Announcement | `kind` = exam, project, hackathon, practical, general; optional `sourceNote` | Fixture needs a practical and a source note |
| Exam | Adds `ownerId`, optional `sourceAnnouncementId`; `verification` tentative or confirmed | Per-student exams; link to the source |
| Notification | Adds required `eventKey`; unique per `(recipientId, eventKey)` | Dedup rule in INTEGRATION.md |
| Commitment | New owner-private record `{ kind, label, start, end, blocking, sourceAnnouncementId? }` | Planning receives bare intervals only |
| AvailabilityWindow | `{ id, memberId, start, end }` | Editable project time |
| PrivateProfile | `{ profileId, ageBand?, goals?, contactVisibility }` kept apart from `Profile` | Privacy separation |
| PersonalTask, Subject, CalendarEvent, Note, Opportunity, ClassroomMember | New records | Needed by P0 views |
| BopsSettings | Flat: color, accessory, size, tone, motion, voiceEnabled, position {x,y in 0..1}, minimized, quietHours? | Matches BOPS_SPEC.md list |
| Timer | Adds `ownerId`, `kind` (timer, stopwatch), optional `label`; `runningSince` required exactly when running | Stopwatch support; timestamp-based elapsed |
| WidgetLayout | Uses `order` (not x/y position), `gridSpan` 1 to 3, optional `pinned` | Controlled responsive grid, not a free canvas |
| WorkspaceSnapshot | Whole demo state, `schemaVersion: 1`, unique IDs per collection, unique memberships, `currentUserId` must exist | Versioned client storage and reset |

## Known gaps carried into later phases

- Team `revision` is not bumped by edits yet. Phase 2 must define which edits invalidate a preview (tasks, availability, commitments, membership) and bump it in one place.
- Commitments have no weekly recurrence yet (timetable repeated blocks, Phase 3).
- Skill IDs are free strings shared by convention (`frontend`, `python`, ...). There is no canonical skill catalogue yet.
