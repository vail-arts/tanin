# MG4 — Student workspace | Master product specification — TANIN by TANENT

## Problem
MG4 – Team Workload Balancer: student project teams often distribute work unevenly and miss deadlines. The planner must assign tasks based on skills and available time, and flag overload. Our extension is to account for real academic commitments (exams, school, tuition, individual study and other projects), not just project task counts. This is a proposed solution to be validated, not a claim that all student teams behave this way.

## Audience and positioning
Primary: Class 11–12 students working on group assignments, practicals, projects and hackathons. Secondary: teachers supervising classroom teams. Digital notebook + project workspace, not an AI chatbot, school ERP, social-media clone or marketing website. BOPS is a customisable rule-based companion. No LLM inference, model training, camera/gestures, always-on microphone or AI key. External tool links are optional shortcuts.

Product name is **TANIN** (uppercase), by TANENT. Use the existing TAIVYN wordmark font for the TANIN wordmark, subject to permitted asset use. The exact font file/family has not been verified or provided in this pack: inspect the user-supplied TAIVYN assets, do not invent a lookalike font or claim exact matching, and use an expressly temporary text fallback only until the correct font is available. Keep Geist for the application UI. Final logo artwork is not yet supplied. Tagline: "Make room for what matters." Existing TANENT/BOPS visual inspiration is permitted in design planning, but importing pre-existing code/assets is contingent on competition permission and asset rights. Do not modify file dates to imply originality.

## Product requirements and priorities
P0 — complete and demonstrate:
- Accessible guest demo, synthetic data, reset; profile, class/stream/section/subjects, self-reported skills and availability; privacy separation.
- Personal dot-grid workspace with a few useful widgets, task and event views, editable notes, calendar/timetable and academic commitments.
- Project teams, invitations with explicit acceptance/decline/expiry (12 hours per invitation), team members and purposeful invites.
- Tasks with required skills, duration, priority, dependencies, deadlines and status; constraint-aware assignment, workload alerts, reasons, preview/confirm, rebalancing and infeasibility.
- BOPS: permitted existing or newly made assets, lightweight movable animation state machine, text/quick commands, timer, response cards with actual app data, basic customisation.
- Responsive navigation, light/dark/scheduled theme, accessible reduced-motion experience, no default loading splash after onboarding.
P1 — implement if P0 verified: classroom announcement sharing, pending vs teacher-confirmed status, teacher supervision with authorised scope, personal exam/subject chapter tracking, more workspace widgets, opportunity bookmarks and source links, native speech support with text fallback, browser push/email adapters if actually configured, optional install where supported.
P2 — later: rich real-world school rollout, external platform aggregation, verified career recommendations, full PWA offline sync, integrated messaging/email delivery, additional hat/voice assets, advanced calendar integrations. No untested or simulated external integration presented as live.

## Secure mode rules
Guest: no login, synthetic fixtures, local session/workspace storage, clearly labelled "Demo · sample data"; no live data, real messages or real delivery. Simulated invite acceptance can use a demo user switcher clearly labelled. Actual shared classroom/team access requires authenticated authorised roles. Do not expose private schedules, age, career goals, contact details or unauthorised students' records. User-selected public-facing school/skills; invitations and messages restricted by membership, consent and server checks.

## Success criteria
- Edit team member skill/time, task deadline and workload → correct deterministic recalculation.
- Detect and explain unavoidable overload/unassigned work (do not force bogus schedules).
- Demonstrate how exam/tuition blocks affect team assignments; confirm before applying changes.
- Explain each assignment with actual computed evidence.
- BOPS uses the same records and executable commands, not generic AI replies.
- Fresh judge session can navigate, make changes and reproduce the workflow without credentials or external AI.
- No unused visible controls, fabricated counters or misleading "live" integrations.
- Public prototype, real test results, honest development log, 60–90 second pitch. Competition requirements are based on the provided brief; verify any additional rules separately.

## Technical defaults
One Next.js/TypeScript app, CSS/Tailwind, targeted Motion animation, pure TypeScript workload and command engines, local demo adapter, Supabase optional live mode, Vercel-compatible deployment. Keep packages small, avoid excessive component libraries, no AI models in ZIP. Target source ZIP below 10 MB without large assets; keep total compact (approx. 10–20 MB or smaller if assets permit). This is a recommendation, not a measured size or hard cap.
