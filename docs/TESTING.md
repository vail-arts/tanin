# Test plan and acceptance gates — TANIN by TANENT

Testing is required evidence, not a statement that tests passed. Record actual commands, fixture IDs, outcomes, date, environment, defects and fixes. Use an existing test runner where possible; avoid multiple competing frameworks. Unit tests for pure TypeScript engine/commands; browser end-to-end smoke tests with one lightweight Playwright setup if feasible. No final ZIP until build checks complete or disclose unfinished work.

## Engine tests (unit and integration)
| ID | Fixture / action | Expected |
|---|---|---|
| W01 | Two eligible members, uneven available time, independent tasks | Assign within free windows and skill thresholds; metrics correct |
| W02 | Missing mandatory skill on every member | Unassigned with skill reason |
| W03 | User marks school/tuition/exam intervals blocked | No overlap; capacity excludes union |
| W04 | Overlapping blocked windows | Count overlap once, use half-open intervals |
| W05 | Task duration greater than any contiguous slot | Unassigned; no hidden split |
| W06 | Dependency finishes after successor deadline | Dependency/deadline reason, no invalid ordering |
| W07 | Missing dependency ID or dependency cycle | Validation error; no fabricated plan |
| W08 | Zero available member capacity | Utilisation null and explanatory state |
| W09 | Fixed assignments overlap or exceed deadline | Conflict; cannot apply until resolved |
| W10 | Completed and valid locked in-progress tasks | Preserve fixed/complete state, replan eligible future tasks only |
| W11 | Pending/declined member has highest skill | Excluded until accepted |
| W12 | Member becomes temporarily unavailable | Preview moves eligible tasks or flags unassigned; no write |
| W13 | Deadline shortened | Preview re-evaluates; existing confirmed plan unchanged until confirmation |
| W14 | Same inputs/order/tie repeated | Identical stable result |
| W15 | Invalid duration/level/task duplicates | Structured validation errors |
| W16 | Partial plan acknowledgement | Apply only after explicit acceptance; unassigned remain visibly open |
| W17 | Revision changes after preview | API rejects stale plan, refreshes |
| W18 | Deadline exactly equals end boundary | Allowed; adjacent intervals do not overlap |
| W19 | Timezone change/DST test where applicable | Store UTC instants, local display correct; no negative intervals |
| W20 | Greedy counterexample in WORKLOAD_ENGINE.md | Greedy unassigned acknowledged; optional bounded improvement can verify feasible alternative |
| W21 | Actually impossible chain | No claim that impossible schedule is feasible |

For baseline comparison, run naive assignments versus engine on identical fixtures; measure violations, skill matches, unassigned, overload minutes, capacity utilisation and runtime. Include baseline limitations; results must come from executed test output, not forecasts. Test realistic small teams (2–8 members, 5–30 tasks) and a larger synthetic stress fixture; record device/browser and task count.

## Core integration
- Fresh browser opens public Try Demo without account. Demo reset returns fixture; editing task/skill/time persists locally, no live data sent. User switcher clearly demo-only.
- Create project team invite with explicit purpose; accept/decline/expire/cancel; accepted-only tasks. Expiry at 12h exact; wrong recipient rejection; duplicate accept idempotent in live mode.
- Add task and preview; calculate before/after from rows, apply changes only when authorised. Changing availability/deadline refreshes. Check BOPS "check workload" matches same data.
- Add academic schedule and exam → correct project capacity; a tentative exam does not silently create a false confirmed block.
- Student posts announcement; classmates see source status; teacher-confirmation simulated in demo or authorised live; changed date updates source-linked calendar.
- Save and restore widget layout, theme, profile, notes, chapter progress and BOPS settings. Removing a widget doesn't delete domain data.
- BOPS commands show actual records, ambiguous match asks choice, unsupported query presents available actions, permission denial fallback, timers after reload, no real mic capture outside hold.
- Notifications unread/read/dedup and deep link; disabled provider never reported as delivered.
- Search/filter profile permissions and opportunity links; no fabricated live announcements.

## Security checks (live mode only; if not built state not applicable)
Two unrelated user accounts and teacher with another classroom. Attempt direct read/write via API/database (not just hide UI) for private profile, commitments, tasks, membership, classroom and notification. Expected denial. Reject tampered sender/recipient/role/expiry/revision, unsafe URL schemes, invalid inputs, duplicate invites, stale plan; confirm transaction rollback. Verify service-role key absent in client/build/source ZIP. Demo cannot interact with live records or send real notifications. Ensure no private student data in test logs or public demo.

## Visual and performance checks
View 360, 390, 768, 1280, 1440px widths; light/dark/auto-theme, long names, empty states, error messages, dialogs, keyboard, touch and reduced motion. Ensure dotted canvas faint disconnected lines, readable foreground, no UI overlap including BOPS, no unnecessary loading, no unexpected theme flash. Verify shader disabled out of view and static fallback. Measure initial route JS and source ZIP; targets in architecture/design; report actual tool output. Test on an older/low-powered device or CPU throttling, while clearly distinguishing simulation. Avoid performance guarantees without measurements.

## Release gates
Confirm product title TANIN and branding across entry, app metadata, dashboard and settings. Verify the actual TAIVYN wordmark font file when supplied, otherwise disclose temporary fallback. Confirm no Git repo was created by the development agents; final repository handoff belongs to the teammate after tests.
Dependency install from lockfile; typecheck; lint if configured; unit tests; browser smoke tests; production build; public deployed link test in fresh guest context; representative MG4 demo works. Final handoff includes completed versus unfinished feature list, known issues, test report and source size. No false "all tests passed" if a command wasn't run. Do not include test recordings or caches in source ZIP.
