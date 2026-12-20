## 20 December 2026 ? Opening animation performance

Smit reported stutter during the intro. Codex helped profile the production build in headless Edge, replace the individual animated grid elements with a single small canvas, and reuse that renderer for theme changes. The diagonal pattern and three-step reveal remain. The landing background now caps the WebGL buffer at 400,000 pixels, or 180,000 on devices reporting four or fewer logical cores. Only the decorative mesh is resampled. Text and controls remain at native resolution.

In local runs at 390?844, 1920?1080 and 2560?1440, elapsed time from starting the Get started interaction until the form entered the DOM went from about 1.03 s to 0.72?0.75 s. The shorter animation accounts for much of this difference. At 2560?1440 and 2? density the background buffer decreased from 3072?1728 to 843?474 and the transition used one canvas in place of 1,196 animated elements. These measurements depend on the browser and hardware.

The production build, 351 unit tests, 17 route checks and browser flows passed. Browser checks covered the diagonal reveal, animation cleanup, the no-canvas fallback, a mid-transition change to reduced motion, and switching themes.

## 20 December 2026 ? Account-free prototype

The team requested direct access without a login session. Codex helped remove the sign-in gate, reconnect local onboarding and add optional shared projects. Personal desks and judge fixtures use separate browser records. The public app does not use the former classroom enrollment flow. BOPS and the workload engine are unchanged.

Each shared project has a server-side Supabase record. Members join by explicitly accepting a one-use code valid for up to 12 hours. A browser key identifies a member only within that project. The team receives a snapshot of usable project slots, skills, display name and time zone. See [setup and limitations](LIVE.md) for details.

Tested a production build with two separate browser profiles and fictional data. Verified onboarding without login requests, invitation consumption, rejection of reused codes, chat delivery without a refresh, shared notes, idea voting, direct messages, unread indicators and viewing an applied assignment on the other screen. The local test suite passed 351 tests and the configured server passed 17 route checks. Confirmed RLS on both new tables and no direct table privileges for browser roles. These are prototype checks, not a full security assessment.

---

# AI & development log — TANIN by TANENT

## 20 December 2026 · Supabase integration

Production follow-up verified the three-session workflow on Vercel, including a BOPS answer based on a confirmed classroom exam. The deployment configuration targets the Mumbai region for database proximity. The route smoke script now checks the sign-in gate and unauthenticated API rejection when TANIN_LIVE=1.

The Vercel Marketplace registration collided with an existing organization name. Codex used the authenticated Supabase CLI to create an independent Free organization and a Mumbai project. The two migrations in supabase/live were applied. Email confirmations are enabled and redirect to the production /app route. Only the production environment in Vercel received the database configuration, with the server credential stored as sensitive. The demo remains isolated.

Three temporary verified accounts exercised the hosted Auth, database and Realtime services in separate browser contexts. The first run exposed a note synchronization problem. The editor now reads later revisions without resetting a draft, serializes queued saves and uses server timestamps. The server also records direct-message read times. The rerun passed, and temporary accounts and classroom data were removed. No model, voice feature or scheduler change was involved.

## 20 December 2026 · Public prototype and integration checks

Codex linked the GitHub repository to Vercel and deployed the [judge demo](https://tanin-six.vercel.app/demo). The public release uses browser storage while hosted Supabase access is pending. No runtime AI was added.

- Added teacher-issued classroom invitations, including recipient verification, expiry checks and server-side limits on invitations and messages. Class details now come from the invitation.
- Synced confirmed exams with students' planners and BOPS, including corrections and cancellations. Applied plans notify the other team members.
- Added repeatable browser integration checks with isolated sessions, disposable embedded PostgreSQL and a loopback sign-in fixture. This checks application logic without making claims about hosted authentication or instant delivery.

## 20 December 2026 · Backend integration

Codex inspected the existing workspace, ran the unmodified app in a temporary copy and then implemented the approved backend changes. The team specified a deterministic tool with typed BOPS commands and no runtime AI. The workload engine, BOPS artwork, voice implementation and sketchbook styling were preserved.

- Added the Supabase JS client, account gate, email authentication flow and authenticated Next.js workspace endpoint.
- Added the [single-division prototype schema](../supabase/live/setup.sql), operator-issued classroom seats, separate 12-hour team invitations, private revision signals and checked writes. The prototype uses the existing domain transactions on the server with account-specific response filtering. See [live setup and limits](LIVE.md).
- Connected the workspace provider and onboarding to the live adapter when configured. Extended BOPS with team task and unread notification summaries. Preserved the isolated demo and browser-only fallback.
- Tested the application locally with synthetic identities, mocked Auth/REST and embedded PostgreSQL. Hosted account testing and public deployment are pending. No paid infrastructure was provisioned.

## 19 December 2026 · Final engineering pass

Codex worked from the uploaded v3 ZIP. The user requested a complete frontend pass with special attention to moving and resizing widgets, an onboarding what-if and an MG4 judge audit. The visual direction, BOPS artwork, authentication, live adapter, Supabase source and dependency manifests were retained.

- Reproduced the adjacent-card drop failure, corrected target indexing, end placement and cancellation, and added pointer, keyboard, menu, touch and persistence checks.
- Reduced repeat work during BOPS drawing, snapping and replies. Added lifecycle tests for animation frames and browser exercises for speech state transitions.
- Hardened personal setup, profile fields, durations, dates, timers, task entry and local storage errors. Added the optional two-student scheduling example.
- Prepared shared workload data once per calculation, reduced bounded-search allocations and checked output parity. Added missed-lock, duplicate-assignment, membership, invitation, stale-write and messaging regressions.
- Corrected time-sensitive reminder and theme test setup by fixing the desktop interaction clock. Checked the production build, routes, responsive themes and local database permissions. No deployment or human-subject research was conducted.

[Final engineering report](FINAL_QA.md) records 346 Vitest passes, 94 local SQL checks, browser coverage, measured timings, audit findings and limitations. Earlier entries below describe their original checkpoints.

## Original planning record

Product: TANIN by TANENT. Competition: ATLAS Hackathon, MG4 Team Workload Balancer. Date: 19 December 2026. This is a starter log of observed planning work; expand it with actual implementation evidence. No app deployment, model training, working engine benchmark or participant research has been completed by this pack. Do not invent prompts, commits, scores, timings, user studies or screenshots.

## Completed planning to date
| Stage | Tool | Actual activity | Human contribution / decision | Evidence |
|---|---|---|---|---|
| Problem understanding | ChatGPT discussion | Compared problem statements, analysed workload and alternatives | Student described class 11/12 school, tuition, exams, absences, group projects and incomplete information | Conversation and MASTER_SPEC.md |
| Product direction | ChatGPT discussion | Considered LLM vs mathematical scheduling; proposed algorithm-first MVP | User chose non-LLM student workflow; requested BOPS and realistic invitations, timetables, announcements | Architecture and WORKLOAD_ENGINE.md |
| UI planning | ChatGPT discussion | Defined monochrome restrained neo-brutalism, dot-grid canvas, motion flow, sidebar, widgets | User supplied design reference, component links, no pink, faded disconnected grid, BOPS interaction and customisation | DESIGN_SYSTEM.md, UI_UX_FLOW.md, BOPS_SPEC.md |
| Architecture | ChatGPT | Produced preliminary architecture and detailed contracts/specification pack | User requested lightweight system and staged collaboration with Claude/Codex | SYSTEM_ARCHITECTURE.md, INTEGRATION.md and this ZIP |
| Identity and handoff | ChatGPT discussion | Finalised product name TANIN, specified TAIVYN wordmark font (exact file pending), updated plans for local ZIP-only development and teammate-owned repo at end | User selected name, font and teammate repository responsibility | Updated specification pack v1.1 |
| Implementation, Phase 1 | Claude Code (Claude Opus 5.5) | Foundation built locally: Next.js + TypeScript project, domain schemas, demo data and adapter, interfaces for engine and BOPS, app shell and navigation | Smit asked for Phase 1 only, local build, no repository, no LLM integration, plus a walkthrough video | Source checkpoint 01 and the Phase 1 section below |
| Implementation, Phases 3–6 | Claude Code (Claude Opus 5.5) | UI and BOPS, onboarding, workspace features, Supabase schema with RLS, tests and final source ZIP | Smit asked for all remaining phases in one run, supplied the TAIVYN BOPS files and chose Azonix-style branding with Geist for the UI | Final source ZIP and the Phases 3–6 section below |
| Deployment/validation | Not yet recorded | Pending | Pending | Add actual results and URL |

## Important prompt evidence (representative actual user requests)
- "whats google or tools , what if take a llm from hugging face perticular for this mg4 state and then name it as taivyn ai and done and then what , tell me drawbacks and scores and also possibilties , i think other would do same"
- "what if we dont put there ai , just normal workflow for students"
- "algo should be made by our hands or what ?"
- "bops can also be on algo"
- "like these , just add light line btwn them but not connect faded it"
- "prepare all files 1st"

These short excerpts show direction/iteration, not proof of implementation. Add actual Claude/Codex prompts when sent, with the output and team review. Do not paste private account details or secret keys.

## Append one row for every meaningful implementation iteration
| Date/time | Model/tool | Actual prompt or faithful labelled summary | Files / source ZIP checkpoint changed | Decision and reason | Issue/fix | Test/evidence | Owner |
|---|---|---|---|---|---|---|---|
| 2026-12-19 08:53–09:35 UTC (14:23–15:05 IST) | Claude Code, Claude Opus 5.5 (effort raised to extra-high at the user's request) | User prompt (verbatim): "Read the attached TANIN build pack, starting with START_HERE.md. Execute Phase 1 from BUILD_PHASES.md. Follow the provided architecture, requirements and integration contracts. Build locally. Do not create a GitHub repository or add LLM integrations. Use the available relevant skills, test your implementation, update DEV_LOG.md, and return the source ZIP. Complete Phase 1 before proceeding." Follow-up: "at last also give video too" | New project; source checkpoint `TANIN_source_checkpoint_01_phase1.zip`. All files listed under "Phase 1 changed files" | Next.js 16.5.3 instead of 15 (15.5 was flagged by `npm audit` for a PostCSS advisory; 16 audits clean). Zod schemas as the single source of types. Demo planning day anchored to the next local day so seeded windows are never in the past | Stale server served mismatched chunks after a rebuild (fixed by restarting); unverified opportunity was labelled "Tentative" (fixed with a separate "Not verified" flag, test added); time ranges wrapped and skill ids showed raw (fixed); favicon 404 (temporary neutral icon added) | See "Phase 1 verification" below: typecheck, 119 unit tests, production build, route smoke 15/15, browser interactions 24/24, width/theme sweep, JS size, video | Claude Code (implementation); Smit (direction, review pending) |
| 2026-12-19 09:40–10:00 UTC (15:10–15:30 IST) | Claude Code, Claude Opus 5.5 | User prompt (faithful summary of a long request): "Proceed with Phase 2: Workload Engine" with skill allocation, availability and commitments, capacity balancing, deadline and dependency validation, overload detection and rebalancing, locks and overrides, explanations, before/after statistics, impossible schedules, determinism and bounded optimisation; connect to shared state for UI and BOPS; compare with naive round-robin; no UI redesign, no BOPS yet, no AI APIs or Python; return `TANIN_source_checkpoint_02_phase2.zip` | `core/workload/*` (engine, intervals, validate, evaluate, explain, preview, app), `core/domain/planning.ts`, `core/domain/schemas.ts` (`currentAssignments` extension), `data/adapter.ts`, `data/demo/adapter.ts`, `data/demo/plan-effects.ts`, `data/live/adapter.ts`, tests, `bench/baseline.report.ts`, `docs/BASELINE_RESULTS.md`; checkpoint 02 | Greedy with deterministic tie-breaks plus a first-improvement local search capped at 100 attempts; scenarios are preview-only and apply always recomputes on current data; team revision owned by the adapter | W04 test expectation was wrong (expected 420 free minutes, correct 360); first synthetic generator was far tighter than real teams (58% unassigned), retuned and the report now prints demand versus capacity and reason codes | See "Phase 2 verification" below: 182 unit tests, typecheck, baseline report | Claude Code (implementation); Smit (direction, review pending) |
| 2026-12-19 about 10:00–10:50 and 13:51–14:35 UTC (15:30–16:20 and 19:21–20:00 IST) | Claude Code, Claude Opus 5.5 | User prompt (faithful summary of a long request): execute all remaining phases continuously and return one complete, tested, optimised source ZIP: UI/UX with BOPS in the monochrome neo-brutalist sketchbook style, black opening screen with a shader and "Make room for what matters.", onboarding with a pixel transition and BOPS fly-to-dock, BOPS customisation, drag, minimise, hold-to-talk, timers, reminders and alerts with no LLM, camera or gestures, workspace widgets, teams, classroom, planner, calendar, opportunities, coverflow, 12-hour invitations, dark theme after 22:00, backend per spec, isolated demo, tests across viewports, DEV_LOG. Follow-ups (verbatim excerpts): "Use our original BOPS design and animations from the previous TAIVYN project, along with the original wordmark font"; "Reuse existing assets only if permitted by the hackathon rules, and document their provenance in DEV_LOG.md"; "Brand wordmark: Azonix-style, customised. Application UI: Geist. Numbers and timers: Geist Mono."; "now give me end zip"; "add that grid light dark animation transition fast" | Final source ZIP `TANIN_source_final.zip`. Files listed under "Phases 3–6 changed files" | Original procedural BOPS sprite ported from TAIVYN instead of a new character; wordmark drawn from TAIVYN's SVG outlines because no font file exists; original shader and coverflow written because 21st.dev sources could not be fetched; live mode kept off with no credentials; adapter `remove` limited to the acting user's own records | Notification counts and headings changed in tests after due-task notifications were added; ambiguous button names in flows; calendar labels used CSS capitalisation (accessible names lowercase); `/app` before onboarding raised an uncaught error from the background due check (fixed, test added) | See "Phases 3–6 verification" below | Claude Code (implementation); Smit (direction, assets, review pending) |
| 2026-12-19 after 14:35 until about 15:30 UTC (after 20:05 until about 21:00 IST) | Claude Code, Claude Opus 5.5 (extra-high effort at the user's request: "switched to extra mode") | User prompt (verbatim opening): "Continue improving the existing TANIN web app. Do not rebuild from scratch or remove working functionality. Use your available UI/UX, motion, frontend and performance skills." Faithful summary of the rest: refine the monochrome sketchbook UI and motion; a widget library in the collapsible sidebar with drag, drop, resize, rearrange, pin, remove and saved layouts; guided onboarding for subjects, skills, school timings, tuition, availability, exams and commitments; project templates; fix cross-team conflicts, locked durations, stale assignments, permission gaps and recurring availability; team conversations, direct messages, task comments, shared notes, ideas, announcements and 12-hour invitations with privacy and teacher permissions, never simulated as live; fix the BOPS sprite reference in Avatar.tsx and disappearing answers in BopsIntro.tsx, add accessories; keep the 264 tests and add regression tests; one final ZIP with backend setup, README and this log. Follow-ups (verbatim): "that's too much make it under limits"; "take as much Time you want to make it perfect till last night I want it bro"; "make it fast bro for now"; "ui should be perfect but"; "so just do ui part not performance and other thing , ui means all transitions , motions ui , aniamtions and more" | Final source ZIP `TANIN_source_final_v2.zip`. Files listed under "Improvement pass changed files" | Kept the engine and adapter design; added rules in one permissions module used by every generic write; weekly routines replace the 14-day expansion; collaboration uses the existing generic create/update with membership rules instead of new endpoints; a dedicated performance pass was dropped at the user's request in favour of UI motion | See "Improvement pass: verified defects" | See "Improvement pass verification" | Claude Code (implementation); Smit (direction, review pending) |
| 2026-12-19 16:04–about 16:45 UTC (21:34–about 22:15 IST) | Claude Code, Claude Opus 5.5 | User prompt (verbatim opening): "Refine the existing TANIN V2 web app without rebuilding it from scratch or removing working features. Focus on premium UI/UX, usability, validation and BOPS interactions." Faithful summary of the rest: keep the sketch notebook look in light and dark; centred onboarding with validation of names, numbers, class, subjects, skills, availability, dates and durations with inline errors; BOPS snapping to four safe corners, listening/thinking/responding/idle states, a morphing bubble instead of the black block, never obstructing content; feature discoverability, widget library, a notification centre with categories and unread counts, an optional walkthrough; shared-layout motion; no fake features, new dependencies or LLM; one tested ZIP. Follow-ups (verbatim): "make it under 35 min more."; "without sacrifice anything bro" | Final source ZIP `TANIN_source_final_v3.zip`. Files listed under "Refinement pass (v3)" | Validation lives in one pure module with unit tests and never rewrites input; the tour only navigates between real screens; the tour offer sits in the top bar so it cannot cover content; workload engine and adapters untouched | Notification tabs overflowed at 360–390 px (found by the browser sweep; tabs now wrap); BOPS showed two rows of duplicate suggestion chips after an answer (hidden when the answer has its own actions) | See "Refinement pass (v3)" | Claude Code (implementation); Smit (direction, review pending) |

## Existing work / asset provenance
BOPS, TAIVYN design knowledge and component references were discussed. No BOPS binary, existing frontend code or third-party component code is included in this specification pack. Before using assets, record exact source and version, whether newly built or previously existing, ownership/license, competition permission, actual modifications and tests. New archive date is not evidence that copied work was created during the hackathon. If organiser policy prohibits reuse, create compliant originals; don't manipulate timestamps or hide source. AI-assisted coding is distinct from an AI-powered product; final product uses algorithms/rules only.

## Evidence before submission
Keep actual changed-file lists, numbered source ZIP checkpoints and selected significant prompts; after the teammate creates the final repository, record the real commit and creation history; screenshots of functional features; output from build/tests; baseline vs algorithm data and methodology; public link and fresh-session demo check. Explain what the team reviewed/changed, known limitations, optional features not delivered. Don't report unsupported metrics. Include concise representative log and source/asset acknowledgements in final PDF, as required by organiser's provided brief.


## Phase 1: foundation (source checkpoint 01)

Date: 19 December 2026. Agent: Claude Code (Claude Opus 5.5), working in a cloud container. Environment: Linux,
Node.js 22.23.5, npm 10.9.9, Google Chrome for Testing 158 (headless) for browser checks. Times below are UTC.

### Skills used
- `superpowers:test-driven-development`: every pure module (time, schemas, theme, routes, seed, adapter, planning mapper,
  selectors, invitation expiry, engine and command interfaces) had its test written first and run red before the code
  existed (`Cannot find package ...` for all suites at 09:00 UTC; the later opportunity-label fix failed 1 test before the change).
- `frontend-design:frontend-design`: design plan checked against DESIGN_SYSTEM.md. The pack fixes the palette, fonts and
  canvas pattern, so those were followed exactly; the one emphasis is the dotted workspace canvas, everything else is quiet.
- Not used: UI UX Pro Max, Impeccable, Vercel and webapp-testing skills are assigned to Phase 3 and Phase 6 in
  BUILD_PHASES.md. No third-party component code from 21st.dev was used.

### What was built
- One Next.js 16 + TypeScript app with one lockfile, Tailwind CSS 4, Geist and Geist Mono (`geist` package), Zod 4.
- Canonical schemas and inferred types for every INTEGRATION.md contract plus the demo workspace snapshot
  (`core/domain`). Refinements are listed in `docs/INTERFACES.md`.
- Demo fixtures from DEMO_FIXTURES.md built relative to launch time: Riya, Aarav, Nisha, Kabir (pending invitation,
  purpose "Presentation and coordination", expiry exactly 12 hours), a fifth pupil Dev for the guaranteed impossible
  team, the intentional manual overload (Riya holds two 90-minute tasks with 90 minutes free), confirmed Physics test,
  tentative student-submitted Chemistry practical that blocks nobody's time, sample chapters, notes and a sample
  hackathon on example.org.
- Demo adapter over versioned browser storage, validating every write, with reseed on corrupt or outdated data and a
  disclosed memory fallback. Live adapter placeholder that refuses everything with `LIVE_UNAVAILABLE`.
- Workload engine and BOPS command interfaces that return `NOT_IMPLEMENTED` instead of invented plans or answers.
- Route map with `/demo` and `/app` namespaces, deep links with not-found states, entry page, onboarding placeholder,
  live-mode notice, app shell (collapsible sidebar, mobile bottom bar and drawer, skip link), theme tokens for light and
  dark, scheduled theme without a flash, the dotted canvas, and read views for every primary section.

### Phase 1 verification (actual commands and output)
| Check | Command | Result |
|---|---|---|
| Dependency audit | `npm audit` | 0 vulnerabilities |
| Typecheck | `npx tsc --noEmit` | No errors |
| Unit tests | `npx vitest run` | 12 files, 119 tests passed |
| Production build | `npx next build` | Compiled; 14 routes (11 static, 3 dynamic) |
| Route smoke | `BASE_URL=http://localhost:3100 node scripts/smoke-routes.mjs` | 15/15 routes passed (status, marker, `nosniff`, no `x-powered-by`) |
| Browser interactions | `node tests/e2e/interactions.mjs` | 24/24 passed, no console or page errors |
| Width and theme sweep | `node tests/e2e/browser-sweep.mjs` | 13 routes x 5 widths (360, 390, 768, 1280, 1440) x light/dark: no console errors, no horizontal overflow, theme applied |
| JS loaded per route | `node scripts/measure-js.mjs` | `/` 176.6 KB gzip; `/demo` 228.0 KB gzip (includes the React/Next runtime) |
| Source ZIP size | `ls -la` on the archive | About 178 KB, 100 files (excludes node_modules, .next, caches, test output) |
| Clean-install check | Extract ZIP to an empty folder, `npm ci`, typecheck, tests, build, smoke, both browser scripts | All passed on the extracted copy (09:31 UTC) |

Interaction checks cover: Try demo without login, keyboard skip link, mark-as-read persisting across reload, notification
deep link to the classroom announcement, sidebar collapse persistence, dark theme persisting and applied before first
paint, reset dialog (focus on Cancel, Escape closes, confirm restores the seed), planner filter, people search, unknown
team not-found state, mobile drawer (open, Escape, navigate), reduced motion and blocked browser storage.

Walkthrough video: `tanin-phase1-walkthrough.mp4`, 69 seconds, 1280x800, silent, recorded with
`tests/e2e/record-walkthrough.mjs` (Playwright screen recording of headless Chrome; a cursor dot is drawn into the page
for the recording only; Playwright used the system ffmpeg). It shows only the features listed above.

Not run: ESLint (not configured; Next 16 removed `next lint`), real-device or throttled-CPU tests, screen reader testing,
live-mode security tests (no live mode exists).

### Open issues and decisions for review
1. Wordmark font: TAIVYN font not supplied. The wordmark uses Geist as a marked temporary fallback (`data-wordmark="temporary-fallback"`).
2. Logo: none supplied. The favicon is a neutral dot mark, not a logo.
3. BOPS assets: none supplied or verified. `public/bops/` holds only a README.
4. Fixture timing: the spec puts Riya's study block "today"; it sits on the planning day (next local day) so project
   windows are never in the past when the demo is opened late in the day.
5. Team revision is not bumped by edits yet (Phase 2 should define it).
6. No weekly recurrence for commitments yet (Phase 3 timetable).
7. Inline theme boot script means a strict script CSP would need a nonce or hash; no CSP header is set yet.
8. "Get started" leads to an honest placeholder until onboarding exists (Phase 3).
9. The interface refinements in `docs/INTERFACES.md` should be reviewed before Codex starts Phase 2.

### Phase 1 changed files
All files are new in this checkpoint: `app/**`, `core/**`, `data/**`, `features/**`, `tests/**`, `scripts/**`,
`public/bops/README.md`, `README.md`, `docs/INTERFACES.md`, `package.json`, `package-lock.json`, `tsconfig.json`,
`next.config.ts`, `postcss.config.mjs`, `vitest.config.mts`, `.gitignore`, `.env.example`. In `docs/`, only `DEV_LOG.md`
was edited and `INTERFACES.md` added; the other specification files are unchanged from pack v1.1.


## Phase 2: workload engine (source checkpoint 02)

Date: 19 December 2026, 09:40–10:00 UTC. Agent: Claude Code (Claude Opus 5.5). Method: tests written first from
WORKLOAD_FIXTURES.json and TESTING.md W01–W21, watched fail, then implemented.

### What was built
- `core/workload/intervals.ts`: half-open interval maths (merge, subtract, clip, earliest contiguous slot).
- `core/workload/validate.ts`: schema plus duplicate ids, project mismatch, missing dependency, dependency cycle
  (iterative DFS), assignments for unknown tasks. Invalid input returns errors, never a partial plan.
- `core/workload/engine.ts` (`1.0.0-greedy+bounded`): capacity = availability in horizon minus the union of blocked
  time; effective deadline = min(task due, project due, start of any locked successor). Task order: earliest effective
  deadline, priority, id. Score 0.45 skill + 0.35 balance + 0.20 slack with documented tie-breaks. Locks and completed
  tasks are preserved; lock problems become conflicts and `canApply: false`. Every assignment carries reason codes and
  evidence; every unassigned task carries reason codes (SKILL_GAP, NO_CAPACITY, NO_CONTIGUOUS_SLOT, DEADLINE_CONFLICT,
  BLOCKED_DEPENDENCY, NO_ELIGIBLE_MEMBER, LOCK_CONFLICT). Bounded improvement: pin one task to another member, rerun,
  accept only a lexicographically better plan, at most 100 attempts.
- `core/workload/evaluate.ts`: audits any assignment set (manual, round-robin or engine) with the same rules and
  metrics, which is how "before" metrics and baselines are measured.
- `core/workload/explain.ts`, `preview.ts`, `app.ts`: plain-language reasons, before/after preview with a change list,
  and the application service (`teamWorkload`, `teamPreview` with what-if, `memberWorkload`) used by UI and BOPS.
- Demo adapter: `previewPlan` (no writes), `applyPlan` (STALE_REVISION, CONFLICT, NEEDS_ACKNOWLEDGEMENT, keeps completed
  tasks and other projects), `setAssignment` (manual move, lock or clear, revision-checked). Team revision bumps when
  tasks, availability, commitments, profiles, memberships or the team change. `overload_detected` and `plan_applied`
  notifications are written in the same validated commit and deduplicated by event key; subscribers receive
  `plan_applied`, `assignment` and `overload_detected` change events.

### Phase 2 verification (actual commands and output)
| Check | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | No errors |
| Unit tests | `npx vitest run` | 16 files, 182 tests passed |
| Baseline report | `npm run baseline` | Wrote `docs/BASELINE_RESULTS.md`; engine had 0 hard violations on fixtures, 30 realistic teams and the 40-member/300-task stress team; round-robin had 765 and skewed manual 843 on the realistic teams |

Measured runtime (Intel Xeon 2.10 GHz, Node 22, median of 5): realistic teams 0.44 ms greedy and 6.68 ms with the
improvement pass per team; stress team 20.8 ms greedy and 1,871 ms with the full 100-attempt improvement pass.

### Limitations
- Greedy plus bounded local search is a heuristic; plans are not claimed optimal, and an unassigned task does not prove
  that no valid plan exists.
- No task splitting: a task needs one contiguous slot (W05 by design).
- The improvement pass costs up to 100 greedy reruns; on large teams (hundreds of tasks) that is seconds, not
  milliseconds.
- Apply recomputes from the current time, so a plan applied minutes after its preview can differ slightly in start times;
  the revision check still blocks applies after any data change.
- The demo has one acting user, so overload and plan notifications go to that user only.


## Phases 3–6: UI, BOPS, workspace, backend and final checks (final source ZIP)

Date: 19 December 2026, about 10:00–10:50 and 13:51–14:35 UTC. Agent: Claude Code (Claude Opus 5.5).

### Skills used
- `superpowers:test-driven-development` for pure logic: timers, widget layout, BOPS state machine, command parser and
  handlers, local workspace seed, adapter `remove` ownership rules, day boundaries, and the missing-workspace fix (each
  test run red first).
- `superpowers:verification-before-completion`: every result below comes from a command run on the final code.
- `frontend-design:frontend-design` for the opening screen, onboarding and sketchbook details within DESIGN_SYSTEM.md.
- Not available in this environment: Impeccable, Vercel and webapp-testing skills. Browser testing used Playwright
  scripts against headless Chrome instead.

### What was built
- **Opening screen** (`features/opening`): black page, original WebGL1 domain-warped noise shader with contour lines
  (reduced resolution, 30 fps cap, paused off-screen and in hidden tabs, one still frame under reduced motion, hidden
  when WebGL is missing), wordmark, "Make room for what matters.", Get started and Try demo.
- **Onboarding** (`features/onboarding`): five validated steps, black-to-white pixel transition (instant under reduced
  motion), BOPS introduction that runs real commands on the new workspace, style choice, then BOPS changes to its bird
  form and flies to the bottom-right corner. Answers become a local workspace (`data/local/seed.ts`) saved in this
  browser only.
- **BOPS** (`features/bops`, `core/commands`, `core/timers.ts`): sprite and animations from TAIVYN (see provenance),
  moods for listening, processing (three dots), responding, concern and celebrate; drag, minimise, hide, reset position;
  typed input always available; hold-to-talk through the browser's Web Speech API only while held; popups with actions;
  timers, stopwatches and reminders that survive reloads; 18 intents including today, deadlines, exams, timetable,
  workload, balance preview, chapter progress, add task, open section and tool suggestions. No LLM, camera, gestures or
  wake word.
- **Workspace**: home widgets (add, move, resize, pin, collapse), planner (tasks, subjects, chapters, exams, weekly
  time), calendar (month, week, list, keyboard navigation, shape marks so category is not shown by colour alone), teams
  (create, invite, accept or decline within 12 hours, workload preview and apply, manual moves and locks), classroom
  (post, teacher confirm, correct or cancel; student posts stay tentative), people search with an original
  dependency-free 3D coverflow, opportunities (https links only), notifications, settings (profile, BOPS, theme,
  in-app notifications, JSON export, reset or delete).
- **Theme switch wipe** (`core/themeWipe.ts`, `features/workspace/themeWipe.ts`): switching between light and dark,
  by hand or at the scheduled 22:00 change, covers the screen with squares in the new theme's colour on the same
  diagonal as the onboarding transition, swaps the theme underneath and clears. About 0.35 s to cover and 0.16 s to
  clear; it never blocks input, skips the first paint and hidden tabs, and is instant under reduced motion. Added after
  the user asked for "that grid light dark animation transition fast".
- **Adapter**: `remove(collection, id)` for the acting user's own records only (FORBIDDEN otherwise); demo and local
  workspaces share one browser adapter with different storage keys and seeds.
- **Backend design** (`supabase/`): 26 tables, row-level security enabled and forced on all of them, anon grants revoked,
  and SECURITY DEFINER functions for team creation, invitations with a 12-hour expiry check, plan apply with revision
  check, and announcement submit and review. Busy time is shared with teammates without private labels.

### Phases 3–6 verification (actual commands and output, final code)
| Check | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | No errors |
| Unit tests | `npx vitest run` | 24 files, 264 tests passed |
| Production build | `npx next build` | Compiled; routes `/`, `/onboarding`, `/demo/[[...slug]]`, `/app/[[...slug]]` |
| Route smoke | `npm run smoke` | 16/16 routes passed |
| User flows | `npm run e2e:flows` | 38/38 passed, no console or page errors (onboarding with reduced motion, pixel transition with motion, planner, calendar, teams, coverflow, invite, accept as Kabir, teacher confirm, student post, https-only links, BOPS timer, hide and show BOPS) |
| Interactions | `npm run e2e:interactions` | 27/27 passed, no console or page errors (includes the theme wipe: overlay appears, dark theme within 0.7 s, overlay removed) |
| Width and theme sweep | `npm run e2e:sweep` | 14 routes (incl. `/`, `/onboarding`, `/app`) x 7 widths (360, 390, 768, 1280, 1440, 1920, 2560) x light and dark: no console or page errors, no horizontal overflow, theme applied on every page |
| Database | `npm run db:verify` | Local PostgreSQL 16 with a stand-in for Supabase auth: 49 SQL checks passed, 0 failed. A deliberate break (profiles readable by everyone) produced 1 FAIL, so the checks can fail |
| JS loaded per route | `node scripts/measure-js.mjs / /demo /onboarding /app` | `/` 222.4 KB gzip; `/demo` 297.7 KB; `/onboarding` 264.4 KB; `/app` 297.7 KB (includes the React and Next runtime) |
| Clean-install check | Extract the final ZIP to an empty folder, `npm ci`, typecheck, tests, build | Done at about 14:07 UTC on the ZIP built just before this line was filled in (the delivered ZIP differs only in this DEV_LOG.md line): `npm ci` exit 0, typecheck clean, 24 files and 264 tests passed, build exit 0, route smoke 16/16 |

The sweep found one real bug, now fixed: `/app` before onboarding raised an uncaught "No workspace is saved" error
from the background due-reminder check. Adapter methods now answer NOT_FOUND (`tests/local-adapter-empty.test.ts`).
The sweep ignores Chrome's own "GL Driver Message ... GPU stall due to ReadPixels" warning, which comes from taking
full-page screenshots of the shader canvas in headless software GL, not from app code.

Not run: real phones or tablets, throttled CPU, screen readers, speech recognition on a real device (headless Chrome
has no microphone), and anything against a real Supabase project.

## Asset provenance (TAIVYN, supplied by the team on 2026-12-19)
The team uploaded `TAIVYN-AI-BOPS.zip` (the team's earlier TAIVYN AI project) in this thread on 19 December 2026.
These parts were reused. They are pre-existing work, not created during this session:

| Source file | Used in | What changed |
|---|---|---|
| `TAIVYN-AI/src/bops/sprite.ts` (procedural pixel BOPS, springs, moods, forms, reactions) | `features/bops/sprite.ts` | Ported with a provenance header. Added colour tones (ink, graphite, stone, sage), hat, glasses and headphones layers (beanie, scarf and bow tie added in the improvement pass), theme read from `data-theme`, strict TypeScript fixes. Changes are marked `TANIN:` in the file |
| `TAIVYN-AI/src/Wordmark.tsx` (SVG outlines of "TAIVYN AI") | `features/brand/marks.tsx` `TaninWordmark` | The T, A, N and I outlines are rearranged to spell TANIN. No glyph was redrawn |
| `TAIVYN-AI/src/BrandMark.tsx` (TANENT spark) | `features/brand/marks.tsx` `TanentSpark` | Used as is beside "by TANENT" |

Not reused, because TANIN's spec rules them out: MediaPipe camera and gesture models, face presence, the "Hey, BOPS"
wake word, and TAIVYN T1 model answers. `Companion.tsx`, `Setup.tsx`, `voice.ts` and `vision.ts` were read for
behaviour only; TANIN's BOPS shell, speech input and commands were written new.

**Hackathon permission is still to be confirmed by the team.** If the organisers do not allow pre-existing assets, the
sprite and wordmark must be replaced with originals before submission.

**Font.** The team named Azonix as the closest match to the TAIVYN wordmark. No Azonix font file is in the source. The
FontSpace listing (https://www.fontspace.com/azonix-font-f30718) marks it "Freeware, Non-Commercial", with a commercial
licence sold by the designer. The wordmark is drawn from TAIVYN's own SVG outlines instead, so no font is loaded for it.
If the team wants Azonix itself, confirm the use is non-commercial or buy the licence first. The interface uses Geist
and numbers and timers use Geist Mono (`geist` package, SIL Open Font License).

**Third-party code.** None from 21st.dev: its component pages could not be fetched here, so the shader and coverflow are
original.

### Limitations
- Live mode is off: no Supabase credentials. The migration is tested only on local PostgreSQL with a stand-in for
  Supabase auth, and has not been applied to any project.
- No real email or push. Notifications are in-app only.
- Weekly free time and commitments are expanded over the next 14 days; there is no recurrence rule model. (Fixed in
  the improvement pass below: weekly routines.)
- Hold-to-talk depends on the browser's Web Speech API (Chrome and Safari); other browsers get the typed input only.
- The demo has one acting user at a time ("Viewing as" switches between sample people).

### Phases 3–6 changed files
New: `features/opening/**`, `features/onboarding/**`, `features/brand/marks.tsx`, `features/bops/**` (sprite, Avatar,
Bops, machine, speech), `features/people/Coverflow.tsx`, `features/planner/{TaskList,Academics,WeekPanel}.tsx`,
`features/workspace/useMutation.ts`, `data/local/seed.ts`, `core/timers.ts`, `core/layout.ts`, `core/themeWipe.ts`, `features/workspace/themeWipe.ts`, `supabase/**`,
`scripts/verify-migration.sh`, `tests/e2e/flows.mjs` and new unit tests. Rewritten or extended: every view under
`features/`, `core/commands`, `core/domain/{schemas,selectors,time}.ts`, `data/adapter.ts`, `data/demo/adapter.ts`,
`data/demo/services.ts`, `data/live/adapter.ts`, `app/**`, `app/globals.css`, `public/bops/README.md`, `README.md`,
`.env.example`, `package.json`.

## Improvement pass (final source ZIP v2)

Requested after the first final ZIP. Nothing was rebuilt from scratch; the 264 earlier tests still pass (one test that
asserted the 14-day availability expansion, which was itself a reported defect, was replaced, and the navigation-order
test now includes the new Messages section).

### Skills used
`superpowers:test-driven-development` (regression tests written first for the engine and permission defects),
`superpowers:verification-before-completion`, `frontend-design:frontend-design` (motion and layout decisions).

### Improvement pass: verified defects and their regression tests
| Defect (how it was confirmed) | Fix | Regression test |
|---|---|---|
| BOPS sprite reference: `Avatar.tsx` exposed its imperative handle before the sprite existed, so the parent's ref stayed null and intro beats and the fly-to-dock never ran (jsdom render showed `ref.current === null`) | Sprite created in `useLayoutEffect` before the imperative handle | `tests/bops-avatar-ref.test.ts` (jsdom; watched fail, then pass) |
| BOPS intro answers disappeared: the answer box used `.tn-pixel`, whose animation ends at opacity 0 | Answer box is a normal box with a separate `PixelReveal` cover | `tests/e2e/flows.mjs` "BOPS intro answer is still visible 1.5 s later" (motion on). Added after the fix; not run against the old code |
| Cross-team conflicts: a member's assignment in another team was not blocked time when planning | `blockedWindows` include other teams' open assignments and locks | `tests/workload-integrity.test.ts` (10 tests, each watched fail first) |
| Locked durations: a lock kept its old end after the task's duration changed | Lock end and assignment end always follow `start + durationMinutes` (adapter, engine, evaluation) | same file (`STALE_DURATION`, lock and assignment sync) |
| Stale assignments: past slots of unfinished tasks counted as live work | Reported as `MISSED_SLOT`, left unassigned for re-planning | same file |
| Permission gaps: generic create/update let any user edit other students' profiles, free time and tasks, and any member apply a plan | `core/domain/permissions.ts` checked on every generic write; apply and manual assignment need owner or manager | same file (FORBIDDEN cases); `tests/demo-adapter-plan.test.ts` now acts as the right user |
| Recurring availability: weekly free time and commitments were expanded for 14 days only, so planning beyond two weeks saw no free time | Weekly routines stored as rules and expanded on demand (DST-safe) | `tests/routines.test.ts` (7 tests), `tests/local-workspace.test.ts` (30–44 day check) |
| Widget corner resize lost the width change when height also changed (two saves from the same list; found with a browser script in this pass) | One save for both axes | `tests/e2e/interactions.mjs` "Corner resize changes width and height together and persists" |
| Sidebar widget flyout painted under the desk (sticky sidebar had no stacking order; seen in a screenshot) | `z-30` on the sidebar | Screenshot check only |
| Drawer widget library pushed the navigation out of view on phones | Library moved into a collapsible section inside the drawer's scroll area | Existing `e2e:interactions` "Drawer link navigates and closes" failed before the fix and passes now |
| Sliding nav marker was hidden on first load (measured before its list was attached) | Measures from its own parent and watches for the active item | `tests/e2e/interactions.mjs` "Active nav marker is drawn on first load" |

### What was built
- **Widget library and desk.** `features/home/WidgetLibrary.tsx` (sidebar, collapsed flyout, drawer), pointer
  drag-and-drop controller `features/home/dnd.ts` (6 px threshold, ghost, Escape cancels, touch), drop slot, FLIP
  movement with the Web Animations API, two-axis corner resize snapped to 40 px rows, masonry packing on an 8 px row
  grid, pin, collapse, remove. `core/layout.ts` gained insert-at-position (never above pinned widgets) and saved heights.
- **Onboarding and templates.** School hours, tuition and coaching, other commitments, free time (or "I'll add this
  later") and exams; nothing is pre-filled. `core/domain/templates.ts` with three project templates and an editable
  `TemplateDialog`.
- **Collaboration.** Schemas `MessageSchema` (team, task or direct scope), `DirectThreadSchema`, `TeamNoteSchema`,
  `IdeaSchema`; readers in `core/domain/collab.ts` that return nothing to non-members; write rules in
  `core/domain/permissions.ts`; notifications `message_received` and `task_comment`; screens `features/collab/`
  (`Conversation`, `TeamSpace`, `MessagesView`), task comments in the team view, Message buttons in People, an unread
  badge on Messages, and a deep link from the notification to the thread. Sample conversations in the demo seed are
  labelled; the local workspace cannot send anything and says so. Messages is a new navigation item, an addition to
  the order in `docs/DESIGN_SYSTEM.md`.
- **Backend.** `supabase/migrations/0002_collaboration.sql`: routines with `team_routine_windows()`, direct threads,
  messages, team notes, ideas and votes, guard triggers (only the text of a message changes; only your own read state;
  notes keep their author; only owners or managers adopt ideas), a notification trigger, row-level security and column
  grants. Teachers cannot read team chats or direct messages.
- **BOPS.** Thinking beat before answers, talking while the answer shows, nod on success, boop on tap, bird form while
  dragged with tilt from velocity, squash on landing. New accessories: beanie, scarf, bow tie (drawn in code in the
  ported sprite, marked `TANIN:`), selectable in Settings and in the intro.
- **Motion.** `features/ui/AnimatedText.tsx` (titles settle letter by letter; screen readers get plain text), staged
  section entrances per page (fill mode `backwards`, so no transform lingers), `features/workspace/NavIndicator.tsx`
  (one marker slides between items in the sidebar and the phone bar), dialog and drawer motion, directional onboarding
  steps, tab and message entrances, widget settle-in, counter pops and gliding workload bars. All off under reduced
  motion.

### Improvement pass verification (actual commands and output, final code)
| Check | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | No errors |
| Unit tests | `npx vitest run` | 29 files, 303 tests passed |
| Production build | `npx next build` | Compiled; same four routes |
| Route smoke | `npm run smoke` | 16/16 routes passed |
| User flows | `npm run e2e:flows` | 49/49 passed, no console or page errors (adds free-time onboarding, the BOPS answer regression with motion on, team chat, task comments, ideas, shared notes, direct messages and unread badge, non-member cannot see the team space) |
| Interactions | `npm run e2e:interactions` | 35/35 passed, no console or page errors (adds library drag with drop slot, handle reorder, two-axis resize persisted after reload, take off from the library, nav marker on first load) |
| Width and theme sweep | `npm run e2e:sweep` | No console errors, no overflow, theme applied on every page |
| Database | `npm run db:verify` | Local PostgreSQL 16 with a stand-in for Supabase auth, both migrations: 94 SQL checks passed, 0 failed |
| Clean-install check | Extract the v2 ZIP to an empty folder, `npm ci`, typecheck, tests, build, smoke, `db:verify` | Done at about 15:29 UTC on the ZIP built just before this line was filled in (the delivered ZIP differs only in this DEV_LOG.md): `npm ci` exit 0, typecheck clean, 29 files and 303 tests passed, build exit 0, route smoke 16/16, 94 SQL checks passed |
| JS loaded per route | `node scripts/measure-js.mjs / /demo` | `/` 223.8 KB gzip (was 222.4); `/demo` 316.3 KB gzip (was 297.7). The increase is the widget library, drag and drop and the collaboration screens; no code splitting was added in this pass |

Not run: real phones or tablets, throttled CPU, screen readers, and anything against a real Supabase project.

### Limitations (improvement pass)
- The live adapter is still not connected to Supabase, so real collaboration between devices is not available. The
  demo's conversations are sample data in one browser; the local workspace cannot send messages.
- No dedicated performance pass (dropped at the user's request); the demo route loads about 19 KB more JavaScript.
- Ideas cannot be turned into tasks automatically; notes and ideas cannot be deleted from the client.
- New dev dependency: `jsdom` (MIT), used only by `tests/bops-avatar-ref.test.ts`.

### Improvement pass changed files
New: `core/domain/{permissions,routines,templates,collab}.ts`, `features/home/{dnd,widgetMeta}.ts`,
`features/home/WidgetLibrary.tsx`, `features/collab/{Conversation,TeamSpace,MessagesView}.tsx`,
`features/teams/TemplateDialog.tsx`, `features/bops/PixelReveal.tsx`, `features/ui/AnimatedText.tsx`,
`features/workspace/NavIndicator.tsx`, `supabase/migrations/0002_collaboration.sql`, `tests/{bops-avatar-ref,
workload-integrity,routines,templates,collaboration}.test.ts`. Changed: `core/domain/{schemas,types,planning,
selectors}.ts`, `core/layout.ts`, `core/routes.ts`, `core/workload/{engine,evaluate}.ts`, `data/adapter.ts`,
`data/demo/{adapter,services,seed,plan-effects}.ts`, `data/local/seed.ts`, `features/home/{HomeView,widgets}.tsx`,
`features/bops/{Avatar,Bops,sprite}.tsx|ts`, `features/onboarding/{Onboarding,BopsIntro,steps}.tsx`,
`features/teams/{TeamDetailView,PreviewPanel,TaskDialogs,WorkloadBars}.tsx`, `features/planner/WeekPanel.tsx`,
`features/people/PeopleView.tsx`, `features/settings/SettingsView.tsx`, `features/workspace/{AppShell,Icon,
WorkspaceRouter,routes-meta}.tsx|ts`, `features/ui/sketch.tsx`, `app/globals.css`, `supabase/tests/rls_test.sql`,
`tests/e2e/{flows,interactions}.mjs`, existing unit tests named above, `README.md`, `package.json`, this log.

## Refinement pass (v3, final source ZIP v3)

Request received 2026-12-19 16:04 UTC; the user then asked for it within 35 minutes "without sacrifice anything".
Every section of the request was touched; the depth of each is stated below rather than implied.

### What was built
- **BOPS** (`features/bops/Bops.tsx`, `speech.ts`, `app/globals.css`): releases spring to the nearest of four corners
  inside a safe area measured from elements marked `data-bops-avoid` (sidebar, top bar, mobile tab bar); BOPS tucks
  half aside while the page scrolls or a widget is dragged; the reply bubble grows from BOPS (transform origin at BOPS,
  tail pointing at it) and shrinks back on close; phase chip for Listening (live transcript), Thinking, answer and
  Ready; a ring fills during press-and-hold; answers reveal word by word. Artwork, sprite moods and customisation are
  unchanged. Reduced motion removes all of it.
- **Onboarding** (`features/onboarding/validate.ts`, `steps.tsx`, `Onboarding.tsx`): centred card; inline errors with
  `aria-invalid`/`aria-describedby` and focus moved to the first invalid field; checks for empty, too short or long,
  non-letter and inappropriate names (a small English word list, not a moderation system), duplicate subjects, skills,
  interests and chapters, symbol-only entries, section format, time ranges and weekdays, exam names and dates (real,
  not past, within two years); stream is now a dropdown; goal has a character counter.
- **Notifications** (`features/notifications/categories.ts`, `NotificationsView.tsx`): category tabs with unread counts,
  Today/Earlier groups, a category chip on each item; invitations stay actionable in place.
- **Discoverability** (`features/workspace/QuickJump.tsx`): Ctrl/⌘K quick jump to every screen, your team spaces and
  classroom; an optional six-step tour (desk, planner, teams, calendar, messages, notifications) offered once in the top
  bar and from the quick jump, remembered in this browser.
- **Consistency**: panels, cards and dialogs use 16 px radius with dashed header dividers; buttons and inputs 12 px;
  status chips are pills; the dotted grid is behind every workspace page; Calendar, Teams and People cards use the same
  1 px ink border; the Planner puts "Your week" under Tasks so the columns balance; main content has bottom room so
  nothing sits under BOPS at the end of a page.

### Verification (actual commands and output, final code)
- `npx tsc --noEmit`: no errors.
- `npx vitest run`: 31 files, 310 tests passed (new: `tests/onboarding-validate.test.ts`, `tests/notification-categories.test.ts`).
- `npm run build`: succeeded.
- `npm run smoke`: 16/16 routes passed. `npm run e2e:flows`: 49 PASS, no console or page errors.
- `npm run e2e:interactions`: 34 PASS, 1 FAIL. The failing check, "Due-task notification was generated on load",
  depends on the clock: the demo task is due at 21:00 local time and due notifications are only created for tasks due
  in the next 24 hours, so after 21:00 IST it cannot pass. It is not caused by this pass and is left for review.
- `npm run e2e:sweep`: see the packaging note below for the final run.
- `npm run db:verify`: 94 passed, 0 failed.

### Limitations (v3)
- The widget library, drag, resize and persistent placement are the v2 implementation; this pass did not change them.
- The tour describes and opens each screen; it does not highlight individual controls.
- Top corners can sit over a page title on short screens; BOPS can be dragged to a bottom corner or hidden in Settings.
- New visual tests are screenshots reviewed by hand, not automated pixel comparisons.

### Refinement pass (v3) changed files
`app/globals.css`, `features/bops/Bops.tsx`, `features/bops/speech.ts`, `features/onboarding/{Onboarding,steps}.tsx`,
`features/onboarding/validate.ts` (new), `features/notifications/{NotificationsView.tsx,categories.ts}` (categories new),
`features/workspace/{AppShell,ui,QuickJump}.tsx` (QuickJump new), `features/planner/PlannerView.tsx`, radius and border
classes across `features/**`, `tests/onboarding-validate.test.ts`, `tests/notification-categories.test.ts`, `README.md`, this log.
