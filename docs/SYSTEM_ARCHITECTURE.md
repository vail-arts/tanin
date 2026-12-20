# MG4 — Student Workspace — TANIN by TANENT
## System architecture v0.2 | 19 December 2026

Status: proposed architecture for review before implementation. No application code has been built by this document.

### 1. Objective and scope

Deliver a publicly accessible, student-specific workload balancer. Academic commitments, skills, availability and deadlines inform fair, explainable task allocation. BOPS is a rule-based companion, not an LLM. The notebook-style dashboard and classroom tools support the MG4 workflow rather than displace it.

### 2. Smallest practical stack

- One Next.js + TypeScript application: UI, route handlers, shared domain logic.
- Tailwind CSS, selected lightweight UI primitives and Motion for targeted transitions. CSS transforms for simple interactions; one lazy-loaded onboarding shader with static fallback.
- Pure TypeScript scheduling and command engines. No Python service, OR-Tools dependency, model weights, paid AI API, continuous microphone capture or separate microservices for MVP.
- Supabase/Postgres for optional authenticated collaboration, server-enforced row policies and event subscriptions. Guest demo mode works independently with synthetic data. Never expose private live data to demo guests.
- Vercel or equivalent compatible Next.js host. Optional push/email delivery adapters are introduced only when configured and tested. Do not label simulated delivery as live delivery.

### 3. Module structure

```text
tanin/
  app/                    # routes, layouts, API handlers
  features/
    onboarding/
    workspace/
    planner/
    teams/
    people/
    classroom/
    calendar/
    bops/
  core/
    domain/               # canonical types, schemas, identifiers
    workload/             # pure deterministic planning engine
    commands/             # intent parsing, validation, actions
    notifications/        # event rules, notification records
  data/
    demo/                 # synthetic fixtures and local adapter
    live/                 # authenticated persistence adapter
  public/bops/            # optimized, permitted avatar assets
  tests/
  docs/
  .env.example
  package.json
  lockfile
```

### 4. Application flow

Guest judge: Try Demo -> isolated demo data -> profile/dashboard -> team -> edit tasks or availability -> calculate plan -> inspect why -> confirm -> assignment updates and BOPS feedback.
Real student: authenticate -> create profile -> accept invitations -> configure availability -> collaborate in authorized teams.

UI -> validated application action -> domain engine -> result -> persistence adapter -> event -> dashboard/BOPS. Authorization and shared writes are enforced server-side in live mode; local demo state has no production privileges. Only the workflow used by the active mode is enabled.

### 5. Shared domain contracts

Use internal immutable IDs and ISO timestamps; schedule boundaries use the student's configured timezone. Store task durations and capacity as integer minutes.

- Profile: id, display name, optional avatar, class/stream/section, subjects, skills (self-reported proficiency), privacy settings.
- Availability: memberId, dated time windows, existing blocked commitments. Teammates see relevant project capacity, not private commitment details.
- Team: id, projectId, member roles, accepted members only.
- Task: id, title, durationMinutes, requiredSkills, dueAt, dependencyIds, priority, status, optional lockedAssignee.
- PlanRequest: members, availability, tasks, horizon and fixed assignments.
- PlanResult: assignments with proposed start/end, per-member utilisation, unassigned tasks and reasons, conflicts, before/after metrics, algorithm version.
- Invitation: sender, intended recipient, team, purpose, expiry time (12 hours), status. Server checks recipient, validity and authority before atomic acceptance.
- Event: id, type, recipient scope, timestamp, related entity id, payload. Never include private schedule details in shared notifications.

Implement shared runtime validation; never trust client-provided role, capacity, invitation expiry or identity on live writes.

### 6. Workload engine (MVP)

Deterministic constraint-aware greedy scheduling with a bounded improvement pass; no claim of global optimality.

1. Validate tasks; reject missing/cyclic dependencies and invalid durations.
2. Compute available time windows after existing commitments and confirmed assignments.
3. Sort ready tasks by deadline, priority and dependency order.
4. Exclude candidates without required eligibility, adequate skill or a feasible time window before deadline. Respect locked assignments.
5. Rank remaining candidates using configurable skill match and projected utilisation, with stable tie-breaking. Prefer feasible assignments that avoid concentrated workload. Recheck dependent tasks' earliest start times.
6. Allocate estimated duration to a valid window; display the plan's assumptions and remaining capacity.
7. Try bounded swaps or reassignments if they improve overload, feasibility or fairness without violating hard constraints.
8. Return unassigned tasks and explicit reasons if no feasible candidate exists. Never silently overbook. Show workload as assigned project minutes / available project minutes; zero capacity handled explicitly.
9. Show proposed changes and require confirmation before shared assignments are persisted. Recompute if the underlying schedule changed.

Define score weights and exact scheduling policy in WORKLOAD_ENGINE.md next. Test against representative irregular availability, different skills, dependencies, deadline conflicts, zero capacity, unavailable team members, invalid data and capacity shortages. Compare against a simple earliest-available/manual baseline using the same inputs. Keep measured results separate from illustrative examples.

### 7. BOPS (no generative AI)

One lightweight state machine: idle, hover, listening, processing, responding, notification, celebration, concern, minimized. Press-and-hold voice input only after permission; release stops listening. Browser recognition support and processing location vary; always offer keyboard/text quick actions.

Command registry maps supported phrases/fields to validated actions (find exam, show remaining chapters, list hackathons, add task, start timer, show workload, preview rebalance). Unsupported input returns supported choices. Clarify ambiguous inputs; confirm significant mutations. Responses are data-driven templates with deep links. External tool recommendations are configurable links, not AI integrations.

Accessories are separate optimized assets/layers, not duplicated avatar videos. Timers store start/end timestamps so returning to the app can reconstruct elapsed time. Background delivery is best-effort and requires a configured service and user permission.

### 8. Security and demo

- Isolated guest demo with clearly labeled synthetic student records, no real emails, no production writes, reset action.
- Authenticated live mode for real invitations, messaging, membership and shared data. Enforce row policies and API authorization by school/team membership. If live auth is not complete, disable those live actions rather than claim security.
- Keep personal schedules, age and career goals private; avoid collecting exact age unless needed. No public exposure of student contact details.
- Invitation expiry checked by server time. No automatic team membership, no redemption by arbitrary users.
- Use verified recipients, opt-in channels, and safe external URLs. No secrets in browser code, repo or ZIP. Announcements distinguish teacher-confirmed and student-submitted status.
- Maintain honest provenance for any reused assets; verify competition and licensing policies before including them.

### 9. Lightweight delivery

Proposed targets, not measured sizes:
- Source ZIP: aim below 10 MB for code/docs/demo; target 10–20 MB or smaller including optimized BOPS assets if practical. Actual BOPS assets have not been inspected.
- Initial JS budget: aim around 300 KB compressed, excluding platform runtime where documented; measure actual route bundles and reduce if necessary.
- Lazy-load BOPS customization, shader, carousel and secondary pages. Use small images and reusable animation layers, no autoplay video, no imported full component catalogs.
- Keep the source archive separate from installed dependencies and deployment output; installed development dependencies may exceed the ZIP size substantially.
- Exclude node_modules, .next, build output, caches, .git, test recordings, environment secrets and redundant assets. Include lockfile and setup instructions. Measure final ZIP before delivery.
- Reduced motion/static BOPS fallback; keyboard access, readable focus states, responsive widget layouts, and manual theme override.

### 10. Implementation order

Develop TANIN in a single local project directory. Claude and Codex must not create or push a Git/GitHub repository. Use clearly numbered source ZIP checkpoints with the same lockfile and actual development log; coordinate changes to avoid overwriting each other. After the implementation and QA are complete, the teammate (not Claude or Codex) creates the GitHub repository and uploads the final approved source. The teammate can then connect the reviewed source to hosting. Record the actual final repository creation date; do not fabricate earlier commits.

1. Lock common domain types, schemas, route map and design tokens.
2. Implement demo data adapter and workload engine with unit tests.
3. Build onboarding, dashboard, team and workload UI against those interfaces.
4. Connect BOPS command registry to real app actions and events.
5. Add classroom, planner and calendar data; implement only integrations that can be tested.
6. Verify cross-device core flows, secure live boundaries where enabled, bundle size and build.
7. Deploy publicly, reset/demo test in a fresh session, document limitations, package source, compile genuine AI & development log and pitch.

### 11. Acceptance checks

Demo can open without login; profile and task edits persist within demo session; invitation workflow has explicit acceptance/expiry; assignment honours capacity, skills and dependencies or flags infeasibility; rebalancing preserves locked/completed tasks; BOPS retrieves actual app data and runs supported commands; no fabricated AI or notification functionality; application runs with reduced motion and voice denied; production build succeeds; public link works; source ZIP size is measured.

### 12. Open decisions

TANIN wordmark font file and final logo artwork, exact scoring weights, scheduling granularity and splitting policy, final data adapter credentials, BOPS asset licence/availability, whether production email/push can be completed in time, and competition rules for pre-existing assets. Teacher and student access rules must be explicitly tested if live collaboration ships.
