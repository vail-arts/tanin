# TANIN

**TANIN by TANENT.** Make room for what matters.

A student workspace and team workload balancer for class 11 and 12 project teams (ATLAS Hackathon, MG4). It balances
group-project work across team members using each person's skills, free time and private commitments, and explains every
assignment. Planning is done by a deterministic algorithm (`core/workload`), not by an AI model.

[Test evidence](docs/FINAL_QA.md) · [Development log](docs/DEV_LOG.md) · [Live setup](docs/LIVE.md)

## Contributors

- Gehan ? backend and integration
- Smit ([@smithansoti6-ops](https://github.com/smithansoti6-ops)) ? frontend and UI/UX

## Run it

Requires Node.js 22 or newer. One lockfile (`package-lock.json`).

```bash
npm ci            # install exactly from the lockfile
npm run dev       # http://localhost:3000
```

Open `/` and choose **Try demo** (sample data, no account) or **Get started** (your own workspace, saved in this
browser only). In **Teams ? New team**, choose **Share by invitation** for a separate online project.

Production build and checks:

```bash
npm run typecheck
npm test                 # unit tests (Vitest)
npm run build
npm start                # serves the production build on :3000
npm run smoke            # in a second shell: route status, markers and security headers
npm run e2e:flows        # needs Chrome: onboarding, teams, invitations, classroom, BOPS
npm run e2e:interactions # needs Chrome: navigation, theme, storage, keyboard
npm run e2e:sweep        # needs Chrome: every route at 7 widths, light and dark
npm run baseline         # engine vs round-robin vs manual, writes docs/BASELINE_RESULTS.md
npm run db:verify        # needs local PostgreSQL 16 binaries: applies both migrations and runs the RLS tests
node scripts/measure-js.mjs / /demo /onboarding   # JS actually loaded per route
```

Browser scripts read `BASE_URL` (default `http://localhost:3000`) and `CHROME_PATH`.

The demo and personal workspace work without environment variables. Optional team sharing uses the three settings in `.env.example`.

## What works

- **Opening and onboarding.** Black opening screen with an original WebGL shader (paused off-screen, one still frame
  under reduced motion), five onboarding steps (about you, subjects and chapters, skills, weekly time, review), a
  black-to-white pixel transition, and a BOPS introduction that answers real questions and then flies to its corner.
  Onboarding assumes nothing: school hours, tuition and coaching, other commitments, free time and exams are added by
  the student (or free time is explicitly left for later). Steps slide in the direction of travel.
- **Desk and widget library.** On the desk, the sidebar holds a widget library. Drag a widget onto the desk to place it
  exactly, or tap to add it at the end. Drag a widget's handle to rearrange (arrow keys also work), drag its corner to
  resize width and height together, pin it to the top, collapse it, or take it off. Widgets pack like a masonry board,
  glide to new places, and the layout is saved. Narrow screens use the desk's own Add widget menu and the drawer.
- **Planner and time.** Tasks by day and week, subjects and chapters, exams with countdowns. Free time and commitments
  can repeat every week (weekly routines with optional start and end dates), so availability never runs out after two
  weeks. Private commitment labels never reach teammates.
- **Teams and the workload engine.** Preview, what-if, apply, manual moves and locks, overload alerts and plain-language
  reasons. Busy time in other teams blocks a member across teams. Locks and assignments always follow the task's
  current duration; past slots of unfinished work are reported as missed and re-planned. Only the team owner or a
  manager can apply a plan or edit tasks; an assignee may only mark their own task done. Project templates (science
  experiment, app or website, report) build tasks with durations, skills, dependencies and staggered deadlines that the
  team can edit before creating.
- **Collaboration.** Team space with chat, shared notes everyone in the team can edit (last editor recorded) and ideas
  to vote on (the owner or a manager adopts or parks them). Comments on every task, with the assignee notified. Direct
  messages between people who share a team or class, with unread counts. Classroom announcements with teacher confirm
  or correct, and invitations that expire after 12 hours. Members-only reads are enforced in the data layer and in the
  database rules. In the demo, conversations are labelled sample data and nothing is delivered to anyone. In the local
  workspace, open a shared team to send messages. Teacher confirmation is available in the demo.
- **BOPS.** The original pixel creature from TAIVYN, with colour tones, accessories (hat, beanie, glasses, headphones,
  scarf, bow tie), size, movement and quiet hours. It listens, thinks, talks, nods and turns into a bird while dragged.
  Typed commands always work; hold-to-talk uses the browser's own speech recognition only while the button is held. It
  runs timers, stopwatches and reminders and answers about today, deadlines, exams, workload and chapters from the same
  data the screens use. It has no AI model, camera, gestures or wake word.
- **Motion.** Page titles settle in letter by letter and their hand-drawn underline follows; sections rise in order; a
  single marker slides between navigation items; dialogs, the drawer, tabs, new messages, counters and workload bars
  move only to show what changed. Theme changes use a pixel-grid wipe. Reduced motion turns all of it off.
- **Theme and access.** Light, dark, device or scheduled theme (dark from 22:00), applied before first paint. Keyboard
  navigation, a skip link, visible focus, reduced motion, and layouts tested from 360 px to 2560 px.
- **Refinement pass (v3).** BOPS springs to the nearest of four safe corners when you let go (never over the sidebar,
  top bar or mobile tab bar), tucks aside while you scroll or drag a widget, and answers in a bubble that grows out of
  it, with listening, thinking, answer and ready states and a ring that fills while you press and hold. Onboarding is
  a centred card with inline, field-level errors for names, sections, duplicates, long entries, times and exam dates;
  nothing you type is silently changed. Notifications are grouped by Invitations, Teams, Messages, Class and
  Reminders with unread counts and Today/Earlier sections. Ctrl/⌘K opens a quick jump to every screen and your teams,
  and an optional six-step tour is offered once in the top bar.

## Backend setup (live mode)

Use [the account-free sharing setup](docs/LIVE.md) for a fresh Supabase project. With no environment settings, /app remains local. /demo always uses separate fictional records.

## Layout

```
app/            routes: /, /onboarding, /demo/*, /app/*
features/       views per section, app shell, BOPS, onboarding, opening screen, brand marks, collab (chat,
                messages, team space), home (desk, widget library, drag and drop)
core/domain     schemas, inferred types, time, selectors, plan-request mapping, permissions, routines,
                templates, collaboration readers
core/workload   workload engine, validation, evaluation, explanations, preview
core/commands   BOPS command parser and handlers
data/           adapter interface, browser adapter (demo and local), local seed, live client and server transactions
supabase/       live/setup.sql and earlier relational migrations
tests/          unit tests, plus tests/e2e browser scripts
bench/          baseline report
docs/           architecture, workload engine, development log and deployment notes
```

## Notes

- The original README attributes BOPS and the wordmark outlines to TAIVYN. No Azonix font file is bundled.
