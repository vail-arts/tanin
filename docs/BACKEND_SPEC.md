# Backend and privacy specification — TANIN by TANENT

## Deployment model
One Next.js application and optional Supabase live collaboration; no separate Python engine. Demonstration runs with synthetic fixture adapter (browser storage per local browser/workspace; clear label, reset). No sign-in wall for judges. Actual private school data, collaboration, invitations, email or push must require verified identity/authorization and configured infrastructure. If live backend is not ready, disable live path and demo-only functionality clearly. Do not create insecure anonymous shared production tables to avoid login.

## Data model (proposed relational tables)
| Table | Key relationships / fields |
|---|---|
| profiles | auth user ID, display name/avatar, optional class/stream, privacy settings |
| private_profiles | owner only, timezone, optional interests/goals/age band and contact settings |
| subjects, chapters | owner subject list and progress |
| skills, profile_skills | stable canonical skill ids, user level, sharing flag |
| availability_windows | owner, permitted project windows, time range |
| commitments | owner, time range, private label, blocking type |
| classrooms, classroom_members | school or scope, class/section, approved role/membership |
| teams/projects, team_members | owner/manager/member, accepted only, dueAt, revision |
| invitations | team, sender, recipient, purpose, status, created/expiry |
| tasks | project, skills requirements, duration, due, status, dependencies |
| task_assignments | task, member, start/end, lock, revision |
| announcements | classroom, author, verification status, timestamp, source |
| calendar_events, exams | owner or scoped class/project, date, status, source entity |
| notifications | recipient, event key, type, entity/source, state, read timestamp |
| notes, widget_layouts, bops_settings, timers | owner preference and personal data |
| opportunities | title, link, dates, eligibility, verification, scope, author |
| contact_messages | only if supported: authorised participants, purpose, content, timestamp |
| notification_subscriptions | owner, opted-in channel/subscription, server-managed delivery state |
| project_activity | project, actor, event, safe metadata, timestamp |

Use PK/FK, indexes on membership/recipient/project/date, unique membership and notification dedup, checks for positive durations and valid time boundaries, status constraints. Verify migration policies and transaction functions if real data is enabled. Store UTC instants; render local time. Prefer deriving free project windows from commitments in server-only code (remove private labels before team query). No direct listing of other students' private commitments.

## Role and access matrix
| Resource | Owner student | Accepted teammate | Teacher assigned to classroom | Guest |
|---|---|---|---|---|
| private profile, notes, schedules | self | denied | denied | synthetic only |
| shared profile skills | own + authorised directory | permitted fields | authorised class members | synthetic only |
| project tasks and plan | accepted scope; manager changes assignment | view and assigned task updates per role | only class-linked projects with authorised role | demo only |
| invite | authorised sender/recipient | only own pending/received or manager-created | class project if allowed | simulated |
| classroom announcements | accepted class, submit unverified | accepted class | verify/correct within authorised class | demo only |
| notification | recipient only | denied | denied | synthetic local |
| contact info | explicit own settings | only consented recipient/sender views if needed | authorised limited use | fake sample only |

Enforce server API auth checks AND default-deny row policies on exposed tables; never trust role or member ID passed by client. Separate private fields physically or via explicitly controlled views; don't accidentally expose through realtime/public object. Validate input server side, sanitize rendered text, restrict URL schemes, prevent open redirects. Avoid storing exact age if not necessary; do not publish school, contact, age or other personal data by default. Allow reporting/blocking if messaging enabled; otherwise no visible live chat control. Keep API credentials server-only, .env.example blank placeholders; do not bundle service key, emails or actual student data. Rate limit invitation/send endpoints and repeated alerts. Treat student data as sensitive.

## Invitations
Authorised manager sends specific recipient/team/purpose. Server creates expiry exactly 12 hours after creation. Recipient receives in-app invitation; live email/push only if opted-in configured and tested. Invitation accepted by intended user, server compares actual now < expiresAt (expiry instant is invalid); check membership authority; transactional membership insertion + accepted status; unique membership/idempotency. Decline/cancel cannot be accepted; expired invite can be resent via new record, not extended silently. No automatic enrollment or open team code bypass. Alerts carry safe project context without private reasons.

## Announcements, timetable, jobs/opportunities
Student posts tentative announcement with source if available, class membership required. Teacher confirms/corrects/cancels only within assigned classroom. Dedup suggestions or update existing record; never overwrite without authority. Calendar uses source entity; confirmed blocking commitments counted once, tentative dates labelled and shouldn't silently block schedules. Saved opportunities link to official/public source and display unverified/verified/manual, eligibility and deadline; no promised crawler or automatic access to Unstop/Devpost. Manually curated for MVP.

## Plan application
Live request project ID and revision, authorised manager only. Load accepted members and permitted availability windows from server, load all tasks and fixed assignments; evaluate engine or verify proposed plan against current facts. Check expectedRevision and constraints transactionally, then write assignments and new revision plus activity/notification records. Stale -> conflict and refresh; no partial writes on failure. Partial plan with unassigned tasks must be explicitly acknowledged; fixed assignment conflicts block apply. Recompute and show updated metrics. Direct POST by unauthorised member or guest must be rejected.

## Notifications
Event records written after successful mutation (or same transaction); recipient scope enforced. Dedup event id + recipient. In-app inbox works without external service in demo. Live opt-in push (supported device, secure origin, permissions, subscriptions, worker, server sender) and email (verified address/provider and clear recipients) are feature flags, not default guarantees. States: disabled / queued / sent / failed only if actual service confirms. Foreground reminders use timestamps; closed-tab/background reliability depends on platform/support. Don't show sensitive schedule labels on lock screens. Provide unsubscribe/quiet hours, retry with limits, avoid duplicate or unrequested email. Never send actual mail from judge demo.

## Integration gates
If Supabase environment absent, demo remains functional and real features unavailable clearly. If email/push missing, in-app only. Use synthetic student names and source examples labelled sample. Test direct API access with guest, member, manager, nonmember, teacher of other class; test expiry, double accept, revision conflicts, duplicate events. No public database access beyond intended permissions. Migrations and .env.example documented. No production security claims without testing.
