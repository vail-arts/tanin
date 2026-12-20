# TANIN · Final QA and MG4 engineering review

## 20 December 2026 · Hosted backend

Production verification on [TANIN](https://tanin-six.vercel.app/app) repeated the three-account flow against Vercel and Supabase. Teacher and student onboarding, classroom and team invitations, membership checks, chat without reloading, idea voting, editing an open shared note, applying a plan with a visible task owner, direct-message read state and sign-out passed. A student posted an exam, the teacher confirmed it, and BOPS answered a typed exam question with that confirmed date on the other student's desk. Temporary classroom and test-user counts returned to zero.

Run the smoke script with BASE_URL set to the deployment and TANIN_LIVE=1. All 17 checks passed, including an unauthenticated POST returning 401. Local-only mode still uses 16 route checks. The deployed no-login demo passed the interactions suite.

The following results supersede the earlier offline-only checks. A local production build connected to the hosted Mumbai backend passed three-account browser checks. The teacher issued classroom invitations to two verified test users. They completed onboarding, joined a team by invitation, shared chat, votes and notes, applied a workload plan and exchanged a private message with unread status. The receiving browser stayed open without manual reloads. The teacher could not open the team's private page or see the direct conversation. Sign-out succeeded. A separate anonymous read of the divisions table was denied.

The test users were pre-confirmed through Auth administration. Delivery of confirmation emails to real inboxes was not tested. Provision teacher roles only after verifying the roster. Do not infer a role from the order of sign-up or a school name. This is a small-class prototype, not a completed institutional security review.

## 20 December 2026 · Public demo and classroom checks

- The production build and type check passed, with 349 tests in 34 files. All 16 smoke routes and the flows and interactions suites passed against the public Vercel prototype in browser-only mode.
- With three fresh browser sessions the classroom fixture checked teacher onboarding, two student invitations and acceptances, team creation, membership, teacher isolation from a private team, chat, idea voting, note persistence and assignment of an owner after applying the plan. The initial 403 for each student before the teacher issues an invitation is expected.
- These checks used embedded PostgreSQL with the live migrations and local substitutes for Supabase Auth and HTTP transport. Cross-user reads were verified by reloading. Hosted Supabase and Realtime are still pending. See [the setup and test guide](LIVE.md).

## 20 December 2026 · Windows integration checks

- Node 24.16.0, Next.js 16.5.3. npm run check passed type checking, 348 tests in 34 files and the production build. The original baseline had 346 tests in 32 files. The prior placeholder tests were consolidated.
- Local production server passed all 16 smoke routes and both Edge browser suites (flows and interactions), including no-login demo, BOPS timer, saved preferences, invitation responses and unread badges. No console or page errors were reported.
- Synthetic server transactions covered two students and one teacher. Checked team membership, expiry, duplicate invitation, role restrictions, stale revisions, assignments, private notes and preferences, DM unread state, teacher review and BOPS summaries. The endpoint test used stubbed Supabase HTTP responses.
- scripts/check-live-db.mjs ran against temporary @electric-sql/pglite with stand-in auth roles. Checked migration, seat expiry, role matching, stale writes, private signals and denial of direct document access. The package is only required for this standalone test.
- Hosted Supabase Auth, Realtime, actual multi-device sessions and Vercel remain unverified. Use fictional data. Follow [the hosted checklist](LIVE.md).

## Earlier QA record

19 December 2026 · Local production build on Linux x64, Node 24.22.3, Chromium 156.0.8078.79. The uploaded v3 archive has SHA-256 `c0bcbc44773292281925acda50329b7f2cc800d1d18a26337eae12065ea49b8a`.

**Judge’s verdict.** The demo shows a working constraint-aware planner and an interactive workspace. It is suitable for a synthetic demonstration. Real student deployment still needs verified enrolment, trusted permissions, safeguarding and a live persistence layer. An unplaced task needs an explicit decision to change staffing, time or scope.

## Evidence

| Check | Observed result |
|---|---|
| Original to final | 310 to 346 passing Vitest tests, 31 to 32 files. TypeScript and production build passed without build warnings. Both benchmark reports passed. |
| Allocation parity | 35 comparisons passed for assignments, unassigned records and metrics. The original and updated workload modules used the same domain helpers. Includes the 30 realistic seeds, the 40-member stress case and the four MG4 sizes. |
| Routing and interactions | 16/16 HTTP checks, 35 interaction checks, 49 flow checks, 12 groups of desk checks and five groups of adversarial browser checks passed. See [raw logs](qa/). |
| Responsive sweep | 25 route or workspace states × 7 widths × 2 themes. 350 checks passed for HTTP, theme attribute, horizontal overflow and app console/page errors. Includes /app with and without saved data, demo team and classroom detail, previews, messages and original opening pages. |
| Control review | [Inventory](controls.tsv) covers 469 JSX sites, including 195 button declarations, 17 forms, 38 Link sites, native inputs, selectors, wrappers and ARIA roles. Rows marked review include labels, groups and status regions. Static wiring review plus targeted browser exercises cannot prove every conditional control works in every state. |

The viewport widths were 360, 390, 768, 1280, 1440, 1920 and 2560 px at 900 px height. Selected screenshots were inspected during the first pass. The root theme check preserves the intentional fixed artwork and light onboarding palette. Chromium screenshot GPU readback notices are excluded. Touch was emulated using Chromium input events. Safari, Firefox, physical devices, a screen reader, real microphone service and long-session heap behaviour remain unverified. No universal FPS, accessibility or leak-free claim is made.

## Browser measurements

Production /demo at 1440 × 900, Asia/Kolkata, headless Chromium. Five alternating 28-step pointer drags between opposing BOPS corners, each with 900 ms settling. Chrome DevTools Protocol counters cover the page during each drag. Answer time runs from form submission to the first frame showing the answer state. Each value is a median. See [before](qa/browser-before.json) and [after](qa/browser-after.json).

| Metric | Before | After | Reduction |
| --- | --- | --- | --- |
| Layout passes per drag | 60 | 0 | 100.0% |
| Layout time in ms | 3.58 | 0 | 100.0% |
| Page scripting in ms | 58.45 | 45.44 | 22.3% |
| Typed answer in ms | 394 | 210 | 46.7% |

BOPS now moves using a transform and coalesced animation frames. The typed command still has a visible thinking beat, shortened from 380 to 190 ms. That timing decision accounts for much of the faster answer. The sample is small and page script time varies. Zero observed layouts applies only to the measured drags.

## Workload timing

The engine still uses skill, balance and slack weights of 0.45, 0.35 and 0.20 with up to 100 bounded improvement attempts. It prepares task order and eligible members once, selects the leading two candidates in a single pass and defers expensive explanations until the winning plan. Each strategy got a warm-up and five timed runs on the same seeded project per size. The table uses median allocation time in a Node Vitest worker, excluding the common post-run audit, workspace mapping and browser rendering.

| Students | Tasks | Before ms | After ms | Speedup | Time saved |
| --- | --- | --- | --- | --- | --- |
| 5 | 10 | 6.91 | 2.75 | 2.51× | 60.2% |
| 10 | 20 | 12.991 | 4.025 | 3.23× | 69.0% |
| 30 | 60 | 191.118 | 36.203 | 5.28× | 81.1% |
| 100 | 200 | 1870.553 | 255.459 | 7.32× | 86.3% |

### Allocation comparison

Each request spans five days with two open tasks per member and seed 4700 plus the team size. These fixtures have no locks. Separate adversarial tests exercise locks and unavailable students. Manual models one overloaded helper by giving everything to the member with the most skills. It is a deliberately skewed proxy. Random draws uniformly with replacement from a fixed seed of 42. Round robin cycles through the roster. These three simple strategies schedule back to back and can assign infeasible work. The common evaluator checks the resulting plans.

| Students | Method | Placed | Open | Overload min | Late | All violations | Skills | Spread pp | Peak % | Time ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5 | Manual proxy | 10/10 | 0 | 0 | 0 | 12 | 1/5 | 34.07 | 85.19 | 0.022 |
| 5 | Random | 10/10 | 0 | 0 | 0 | 10 | 1/5 | 17.59 | 54.17 | 0.02 |
| 5 | Round robin | 10/10 | 0 | 0 | 0 | 9 | 0/5 | 15.19 | 54.17 | 0.15 |
| 5 | TANIN | 6/10 | 4 | 0 | 0 | 0 | 1/5 | 2.59 | 14.81 | 2.75 |
| 10 | Manual proxy | 20/20 | 0 | 720 | 9 | 38 | 4/15 | 65.71 | 209.09 | 0.054 |
| 10 | Random | 20/20 | 0 | 105 | 5 | 30 | 4/15 | 12.06 | 36.36 | 0.034 |
| 10 | Round robin | 20/20 | 0 | 120 | 4 | 27 | 4/15 | 5.97 | 29.55 | 0.17 |
| 10 | TANIN | 4/20 | 16 | 0 | 0 | 0 | 1/15 | 6.02 | 15.91 | 4.025 |
| 30 | Manual proxy | 60/60 | 0 | 4005 | 23 | 105 | 10/38 | 122.14 | 680.43 | 0.117 |
| 30 | Random | 60/60 | 0 | 0 | 8 | 80 | 3/38 | 20.86 | 77.78 | 0.092 |
| 30 | Round robin | 60/60 | 0 | 0 | 6 | 71 | 1/38 | 9.19 | 50 | 0.456 |
| 30 | TANIN | 49/60 | 11 | 0 | 0 | 0 | 28/38 | 13.48 | 60.42 | 36.203 |
| 100 | Manual proxy | 200/200 | 0 | 14340 | 154 | 459 | 26/135 | 236.43 | 2376.19 | 0.264 |
| 100 | Random | 200/200 | 0 | 135 | 19 | 269 | 19/135 | 21.94 | 135 | 0.328 |
| 100 | Round robin | 200/200 | 0 | 75 | 15 | 240 | 18/135 | 19.08 | 183.33 | 1.428 |
| 100 | TANIN | 186/200 | 14 | 0 | 0 | 0 | 125/135 | 12.32 | 50 | 255.459 |

Skills count matching placements over **all** tasks needing a skill, including unassigned tasks in the denominator. Spread is the population standard deviation of utilisation across people with positive capacity, in percentage points. Overload sums minutes exceeding individual capacity. Late counts work scheduled beyond its deadline or horizon. An assignment can trigger several violations. Open tasks are reported separately.

The 10-student case placed just 4 of 20 tasks. Its low spread and zero violations do not establish a fair or complete outcome. The four TANIN plans together placed 245 of 290 tasks. The other 45 remained open. The faster naïve strategies traded feasibility for coverage. The bounded solver can miss valid arrangements. These samples do not measure the quality of a human planner or establish optimality.

All quality fields in [before](mg4-before.json) and [after](mg4-after.json) match. The [additional baseline](BASELINE_RESULTS.md) uses separate fixtures and counts skill matches among placed tasks. Runtime varies by hardware and load. Large synchronous previews can still block a slow phone.

## MG4 judge audit

### What works locally

- **Desk.** Dropping on the next card previously left the order unchanged. The target now follows the nearest card rectangle, with an end position, stable marker and edge scrolling. Pointer cancellation and Escape clear the drag state. The grip, keyboard and move menu preserve the pinned group. Width snaps to columns and manual body height to 40 px increments. Verified adding from the library, adjacent reordering, moving to the end on desktop, pinning, resizing, undoing a drag, restoring auto height, reload, collapse, removal and reset. The phone check used touch for moving and resizing.
- **BOPS.** The pixel artwork and morphs remain. A single animation loop handles overlapping timed reactions. Still portraits stop scheduling frames. Drag and snap no longer change layout coordinates every frame. Old reply timers and speech callbacks are cancelled. Browser checks changed each accessory, tested slide-to-cancel, listening, thinking, response, minimisation and restoration. Speech recognition was mocked. The canvas check detects changes, with no claim of pixel-perfect equivalence.
- **Setup.** The optional review example uses the real planner on two fictional students with 40 and 30 minute tasks. Both free, one away and a 25 minute deadline placed two, one and zero tasks respectively. No sample members or jobs carry into the personal workspace. Browser checks covered missing answers, duplicate availability, blocked storage, bad dates, empty, negative, fractional and excessive durations and a valid save. The demo still has its in-memory fallback.
- **Scheduling.** Accepted member IDs drive eligibility. The planner clips availability and subtracts busy time and other teams’ open assignments. It checks duration, prerequisites, deadlines, skills and locks. Regression cases include all students unavailable, overlapping windows, concurrent work, missed and overlapping locks, malformed and repeated entries, invalid what-if scenarios, partial acknowledgement, stale previews and shared-student changes. The equal-work test assigned one hour per person at all four sizes and checked reversed input order. A lock conflict remains visible and blocks automatic application. A manual override can still record an infeasible choice with warnings.

### Trust and safety findings

| Priority | Judge’s question | Evidence, mitigation and residual risk |
|---|---|---|
| Critical before live use | Can two students with identical names or school, class and division details see each other? | Matching fields confer no membership in the tested paths. The code uses explicit profile, classroom and team IDs. Personal IDs are local to the snapshot. The demo seeds a synthetic roster and allows persona switching. There is no verified school directory, student identity or enrolment proof. Live use requires trusted unique accounts, verified classroom rosters and explicit consent. |
| Critical before live use | Who can act as a teacher or add a teammate? | Teacher review checks the role in that classroom. A team creator owns the new team. Joining an existing team through the demo requires an invitation and acceptance by its recipient. Sending checks the shared roster and owner or manager role. Acceptance rechecks sender authority. Duplicate, wrong-recipient and expired invitations are covered. The 12-hour window uses device time in the client. Browser state and role switching cannot prove real teacher authority. |
| High | Can false skills or availability change work distribution? | Out-of-range or missing skills and invalid durations fail validation. A plausible inflated skill qualified a student in a regression case. Removing claimed availability removed that student's placement. Overlapping availability cannot create additional capacity. Reliable estimates and truthful claims still need human review, feedback and a way to correct disputes. A low utilisation spread alone is insufficient evidence of fairness. |
| High | What happens with simultaneous assignments? | Shared-student changes invalidate related previews. A stored snapshot comparison rejects an older tab's attempted overwrite. Time slots from other teams reserve capacity. Browser storage cannot guarantee atomic simultaneous writes or coordinate independent devices. Manual overrides and tight or stale locks still need review. |
| High | Are private commitments and conversations protected? | Plan requests use blocked intervals without private labels. Message routing checks participant IDs and shared scope for new direct posts. Impersonated reads and restoring deleted posts are guarded. Prior participants can retain history and previews may expose text. Storage is plaintext and shared within the browser origin. The demo offers no real delivery, moderation, reporting, blocking or retention guarantees. Browser speech services may process audio externally. Use fictional data. |
| High | Are database permissions verified? | The supplied migrations and 94 existing checks ran unchanged in a disposable PostgreSQL 17.12 cluster with the project's stub auth. [All 94 passed](qa/pg-verify.log), including role checks, private intervals, membership, invitation expiry, revision checks, overlapping bookings and messaging access. The live adapter is unavailable. Production grants, actual accounts, administrator provisioning, server enforcement of all planner constraints and deployed Supabase behaviour remain unverified. |
| Medium | Can a real plan still be wrong? | The solver assumes indivisible tasks, credible estimates, recorded availability and the device clock. It cannot see external calendars or unrecorded work. It optimises one team at a time. Long horizons can make recurring availability expensive. Daylight-saving gaps are checked on form input, while repeated wall times and unusual time zones need wider coverage. |

## Reproduction

Use the lockfile and a Chromium installation. Run the server in its own terminal after the build. Browser scripts use isolated contexts. The database test needs PostgreSQL server and client utilities with the supplied extension support, and creates a throwaway cluster. No application credentials are needed.

```bash
npm ci
npm run check
npm run baseline -- --maxWorkers=1
node scripts/audit-controls.mjs
npm start -- -H 127.0.0.1 -p 3210
```

```bash
export BASE_URL=http://127.0.0.1:3210 CHROME_PATH=/usr/bin/chromium
npm run smoke
npm run e2e:interactions
npm run e2e:flows
node tests/e2e/desk.mjs
node tests/e2e/adversarial.mjs
node tests/e2e/performance.mjs
npm run e2e:sweep
PG_BIN=/usr/lib/postgresql/17/bin npm run db:verify
```

For the original timing comparison, copy only bench/mg4.report.ts and tests/e2e/performance.mjs into an extracted v3, install its locked dependencies and run the same benchmark and production browser measurements. Set MG4_STAGE=before for the original benchmark. For the parity check, place the original at ../original/tanin relative to this app, copy [the comparison harness](qa/parity.report.ts.txt) to bench/parity.report.ts in a disposable copy of the final project, and run `npm run baseline -- parity`. The comparison harness is stored as text so the standalone build does not need v3.
