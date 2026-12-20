# User experience specification — TANIN by TANENT

## Entry and onboarding
Opening: full black background, small uppercase TANIN wordmark in the verified TAIVYN font, understated "by TANENT" if useful, no marketing navigation. If the font is missing, keep an explicit temporary wordmark fallback pending the real asset. Center one H1 "Make room for what matters." Subline "Your studies, projects, teams and time. Together." Primary "Get started"; secondary "Try demo". Try demo bypasses onboarding into a resettable synthetic workspace; it must be immediately visible and labelled. Returning students skip intro unless they reset/replay it.

Full-screen onboarding (optional monochrome shader behind content; static fallback). One focused step at a time, progress communicated, back/next, keyboard, editable after setup. Ask only necessary information; do not demand exact dates of birth or student contacts. Fields:
1. Identity: name required, picture optional, age band optional/private; choose class 11/12, stream, school/section/division (optional for personal demo, required where classroom membership needs it).
2. Subjects and chapter tracking: chosen subjects, optional custom subject; add chapters and mark completion, without making up official syllabus.
3. Skills/interests: academic, technical (Python/React/robotics etc.), creative (design/video), communication and management; self-select levels 1–5 and optional interests. Private goal/recommendations separate from public profile, not a résumé wall.
4. Availability: timezone, school/tuition/study blocks, personal unavailability, available project time, exam dates; inline validation, no forced full schedule. Private labels never go to team members.
5. Classroom/team: join via invitation or skip; do not substitute open access for authentication. Demo allows synthetic invitations.
6. Review; save; pixel-grid transition from black to white (first-run only).
7. Meet BOPS: "A little companion for everything you have going on." BOPS enters/floats, short interactive demonstrations (show deadline, start timer, check load). Explain it is a rule-based companion. Morph to customisation — accessory choice, colour, size, motion, voice, saved placement. Skip allowed; BOPS flies to dock as the workspace appears. Do not block completion waiting for unavailable assets or permissions.

## Home: Student desk
Top: contextual date + concise greeting, notification bell, Add widget. Example date greeting only if current time/timezone supports it. Four initially visible widgets: today's plan, nearest deadline, active team workload, personal notes. Dotted canvas with faded disconnected lines. Add menu: exam countdown, subject progress, timetable, calendar, timer, opportunities, quick links. Widgets edit/move/resize/pin/collapse/remove via menu or drag; save layout, provide reset. Cards show actual state; empty with "Add task" rather than fake counts. Responsive controlled grid, not infinite canvas. Personal quick-create, saved theme and BOPS floating companion.

## Planner
Today/Upcoming/Completed filters, list and weekly time view; task details include due date/time, duration, subject/project, priority, status, dependencies if project task. Personal task completion and editing; confirmed team tasks have sharing/permission indicators. Subjects > chapter checklist > exam date/syllabus label > progress and suggested next unfinished tasks based on due date plus available time. Calendar and workload are consistent; conflict badges open affected items. Timetable editable repeated blocks; show school, tuition, personal and fixed commitments in owner's view only.

## Teams (core MG4)
List active teams; create project title/purpose/deadline; choose members via invitations only. Pending/accepted/declined/expired, expiry shown. Within team:
- Overview: project date, status, actual progress.
- Members: skills and permissible project capacity; no private schedule labels.
- Tasks: owner/status/deadline/estimated duration/required skill and dependency editor; manual lock where authorised.
- Workload: per-member assigned vs available minutes, utilisation, overload or capacity warning, "Preview balance", explanation and unassigned list.
- Preview result: before vs after plan in consistent units, changed owners/times, task reasons, unavailable capacity; no silent changes. "Apply plan" only if valid, authorised, fresh revision. If infeasible, explain missing time/skill/dependency and let user adjust. Do not silently discard required tasks.
- What-if scenario: temporarily make member unavailable or shorten deadline → recompute preview → compare → discard or confirm. No persistent changes until confirmation.
- Activity: actual changes, invitation and deadline events. BOPS can open them.

## Classroom
Join by code/invite with backend authority or demo fixture. Classroom overview, announcements, subject lists, subgroups for projects/practicals. Student-submitted announcement: title, date/time or tentative, category (exam/project/hackathon), source note/link, permissible classroom audience. Display clearly as unverified until teacher confirmation. Teacher can correct/confirm/pin within assigned class. Display rescheduled/cancelled events and update calendar; dedupe proposed duplicates; report action. Absence scenario: open missed/unread announcements, date and verified status; no invented announcements or automatic discovery. Class announcements do not expose individual absences to other students.

## Calendar
Month/week/day or mobile agenda; filters Academic/Project/Competition/Personal; upcoming deadline and reminders. Distinguish tentative, confirmed, changed/cancelled. Calendar events from tasks/announcements link to original item. Conflicts can reduce project availability only through confirmed blocking rules.

## People
Class and permitted connection list with search/filter by skill; optional coverflow preview for a small number of eligible profiles, alternate list. Profile displays name, optional picture, stream/class/division if shared, skills, shared interests, relevant project involvement and opt-in availability. Private interests/goals, age, contact info and personal schedule hidden unless explicitly authorised. Contextual action "Invite to project" / "Invite to hackathon" with picker, purpose, expiry. Message/email actions only if actual supported and recipient consent/permissions; for demo, clearly label simulated contact. No public social feed or stranger browsing.

## More: opportunities and tools
Saved opportunities from user/teacher manually submitted source links: official link, eligibility (age/class constraints and unknowns), online/offline, date, registration deadline, source/verification status. No fabricated current events or scraping claims. Optional configured links to Unstop, Devpost, official organisers. External ChatGPT, Claude, Gemini, Grok, GeoGebra, Canva, GitHub suggestions based on category (not embedded models, no guarantee of suitability). Respect school academic-integrity rules. Open safe HTTPS links; install suggestions only if supported/app actually available. Don't auto-download.

## Settings and student controls
Profile, personal schedule/timezone, theme (auto/manual/system), workspace grid/layout, BOPS customisation, permissions, notification preferences, privacy/contact permissions, demo reset/replay. Voice opt-in, no camera/gestures. Notification screen shows unread/all, type, date, action and mark read; no false delivery status. Teachers have class/project view and workload summaries with authorised visibility, not private student reminders.

## Mobile and interaction
Keep essential Home/Planner/Teams/Calendar reachable. Additional routes in drawer. Portrait: single column widgets, timetable agenda fallback, responsive charts and scroll inside tables only. BOPS movable above safe areas, minimise if space constrained. No persistent modal or keyboard-covering popup. Preserve layout per breakpoint or responsive rules. Respect touch targets, keyboard controls, focus, reduced motion, permission denial, empty data, errors, slow connection. No artificial loading screens on normal navigation.
