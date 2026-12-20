# Demo scenarios and seed requirements — TANIN by TANENT

All names, classroom identifiers, events, tasks and account records below are synthetic. Use obvious school-safe demo data. Build default calendar fixtures relative to local date/time at first launch or seeded reset so judges see useful upcoming dates; never label sample events as actual current organiser announcements. Dates in WORKLOAD_FIXTURES.json are fixed unit-test instants, not live calendar deadlines. A user who tries the product should be able to edit the synthetic data.

## Default classroom
Class 11 Science · Section A (sample). Subjects Physics, Chemistry, Mathematics, English, Computer Science. Populate 3–5 synthetic pupils with varied skills and availability. Offer a clearly labelled demo teacher role if announcement flow is built.
- Riya: technical frontend level 4; UI/design level 4; study block today late afternoon; project availability 90 minutes.
- Aarav: backend level 5; Python level 4; tuition during early evening; project availability 120 minutes.
- Nisha: research level 4; writing level 5; Chemistry exam tomorrow; project availability 60 minutes.
- Kabir: presentation level 4; management level 4; project availability 120 minutes.
Skills are self-reported; do not assume student names or schedules belong to real people.

## Core team fixture: Physics Project
Create task records with duration and appropriate due dates inside real relative horizon: frontend/prototype (90 min), data processing (90 min), research/notes (60 min), slides (60 min), final review (30 min after slides/prototype). Provide one intentionally overloaded manual nonlocked assignment (e.g. Riya assigned two 90-minute tasks despite only 90 minutes availability), making overload visible. Assign other tasks in a way that permits at least one clearly improved plan; test before displaying. Display exact computed values, not prewritten before/after numbers. Demo invitation for Kabir: pending, purpose "Presentation and coordination"; acceptance in demo role switch unlocks eligibility. Show explicit expiry 12 hours from creation in simulated data, not actual email.

## What-if fixture
Temporarily remove one available member or shorten project deadline; demonstrate changed assignment, unassigned reasons or partial plan; revert until user confirms. Keep one separate guaranteed impossible fixture: a high-skill task whose only qualified member has zero availability. This should display a skill/deadline/capacity issue and no bogus assignment.

## Classroom and planner fixtures
- Sample Physics test at a relative future date, clearly teacher-confirmed fixture.
- Student posts Chemistry practical date "tentative"; teacher confirms in demo, calendar updates associated item. If absent, user can open unread announcement.
- Personal notes and chapter lists with few complete and incomplete entries; no claimed official syllabus.
- Academic school/tuition/study blocks (private to owner with derived windows for team).
- One sample hackathon opportunity (label sample, no false live registration; editable source URL). Allow user to add actual opportunity manually with source and verification status.
- BOPS sample: "Show my upcoming Physics exam", "Check team workload", "Find my project" and 40-minute timer; answers come from state, not canned fixture strings. Reset demo returns to seed and clears demo notifications.

## Showcase order
Try Demo -> Teams -> overload seen -> change availability because of exam -> preview -> confirm feasible plan or explain partial result -> BOPS retrieves same workload -> show personal calendar and announcement path. This proves MG4 first; onboarding animation shown only as supporting feature. Always test seeded scenario end-to-end after changing fixture.
