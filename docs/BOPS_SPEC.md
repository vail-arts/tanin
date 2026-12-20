# BOPS — Rule-based student companion (no AI model) — TANIN by TANENT

## Identity and assets
Use permitted existing BOPS design/animation resources only after verifying original files, license/contest reuse. User owns/uses BOPS concept; assets are not included in this specification pack. Until supplied and allowed, use a lightweight, clearly temporary original avatar shell, not counterfeit original assets. Don't add AI calls, camera, hand gestures, snapping detection, wake-word background microphone or always-listening mode. BOPS is an event-driven companion whose personality comes from motion and helpful actions.

## State machine
Idle → hover → listening (press/hold with permission) → processing (on release and actual parsing/action) → response → idle. Separate states/overlays: notification, focus/timer, celebration, concern, error, minimized, quiet/DND. Event priorities: microphone state and direct action > conflict/error and user-requested response > invitations/relevant reminders > celebration > idle. Queue lower-priority notifications; deduplicate by event key; no interruption of active command unnecessarily. Cancel or unmount stops mic/listeners/animation; never leave recording active. Hover subtle orientation on desktop; touch has no hover dependency.

Press-and-hold input (pointer down, up, cancel; release outside element and loss of focus handled). For supported browser speech:
1. First use asks permission after deliberate interaction. Clear listening indicator and cancel; do not imply processing is local if browser service may be remote.
2. While held animate listening. Release stops recognition and routes final transcript to parser; handle final-result delay safely, avoid repeated execution.
3. Actual processing (look up + three dots above head); do not add long fake thinking delays. For fast command, a brief seamless transition suffices.
4. Pixel-grid/morph reveal a compact response card, anchored near BOPS but not clipped; scroll inner content when needed.
5. Card includes real result and meaningful action buttons/routes. Open relevant section inside same workspace; external tools show clear outbound link.
6. Permission denied/unsupported/browser errors: text quick actions; BOPS says voice unavailable, not app broken. Always provide keyboard-accessible button/text fallback; reduced-motion equivalent.

## Avatar personalisation
Original shape and expression (if permitted) stay consistent. Accessory layers: none, simple hat, glasses/nerdy, headphones; add more only if optimized. Color variants neutral or muted, theme adaptive. Size small/medium/large, voice toggle, calm/playful/focused (template tone + motion), reduced motion/full/static. Drag/dock corners with position persistence and bounds; keyboard menu to move/reset. Avoid covering sidebar, primary actions, chat-style quick action field or mobile keyboard. Hide/minimize and restore. DND schedule, grouped notifications. Low-end fallback uses static image/CSS transforms and no shader. Avoid repeated video files for each accessory; lightweight sources, no duplicate full-length animation assets.

## Supported command registry
Deterministic parser normalizes whitespace, casing, punctuation and common phrases, extracts known records by title/id. Suggested actions and forms are primary; open-ended text not promised. If ambiguity, present matching choices instead of guessing. Dates interpreted in configured timezone; preview exact date/time in confirmation. Do not infer official school facts from missing data. No network browsing built into BOPS.

| Intent | Example | Actual behavior |
|---|---|---|
| SHOW_TODAY | What do I have today? | Query today's tasks/events, count and link |
| FIND_TASK | Find my chemistry project | Match accessible task/project title; choices if duplicate |
| SHOW_EXAMS | When is Physics exam? | Query stored confirmed/tentative exams, unknown date honestly |
| CHAPTER_PROGRESS | How many Physics chapters are left? | Count total vs complete, show remaining names; if no plan, add chapters |
| DEADLINE | What is my next deadline? | Sort accessible dated pending tasks/events |
| SHOW_OPPORTUNITIES | Show my hackathons | List saved/submitted opportunities with status and source |
| SHOW_WORKLOAD | Am I overloaded? | Fetch computed capacity and assigned minutes; no fabricated interpretation |
| TEAM_WORKLOAD | Check my team's workload | Authorized summary, visible skill/capacity only |
| PREVIEW_BALANCE | Rebalance my team | Produce preview; explicit apply from authorized team page |
| ADD_TASK | Add math revision tomorrow | Draft title/date/duration; ask missing fields; confirm before saving |
| SET_REMINDER | Remind me at 7 PM | Draft and validate target/date/time, confirm, schedule in-app/available delivery |
| START_TIMER | Start a 40 minute timer | Valid bounded duration; start or ask to replace current timer |
| STOP_TIMER | Stop my timer | Stop/pause/resume with explicit controls |
| STOPWATCH | Start stopwatch | Store timestamp, pause/resume/reset |
| SHOW_TIMETABLE | My timetable tomorrow | Retrieve personal schedule, link |
| OPEN_SECTION | Open calendar / my planner | Safe in-app route |
| SUGGEST_TOOL | Help with coding/revision/research | Static configurable curated link options, not a tool call |
| HELP | What can you do? | Supported command list and quick actions |

For task actions with uncertain entity/date, return clarification card; destructive/shared changes always confirm and enforce authorization in same service as UI. Text command engine has structured quick action alternative (exact parameters rather than brittle NLP). No unsupported question answered as if general AI.

## Timer/notification behavior
Store runningSince, elapsedBeforePause, targetDuration and state using real timestamps. Recompute elapsed on resume/reload; do not depend on counting setInterval ticks. Foreground UI updates efficiently; background web delivery requires configured permission/backend, do not claim guaranteed closed-tab alerts. No excessive notifications.
Events: accepted/expired invitation, announcement added/confirmed/changed, upcoming exam/task due, overload detected, plan applied, task completed, timer finished. Render meaningful safe reason, link to matching route, respect DND/quiet and user preference, no sensitive lock-screen text. Demo uses in-app events only; no real email or push. BOPS notification status reflects actual delivery.

## Tool shortcut examples
Concept: ChatGPT/Gemini; coding: Claude/ChatGPT; reasoning/research: Gemini/Grok/ChatGPT; math visualization: GeoGebra; slides: Canva; collaboration: GitHub. User can configure/disable. These are suggested external links only, not superiority claims or automated downloads. Validate safe HTTPS; open intentionally, no surprise navigation. Encourage school policy compliance.

## Tests
Verify press/release/cancel, permission denied, unsupported input, ambiguous subject, no permitted access, valid command actually updates shared state when confirmed, link opens correct route, no fake data. Timer after tab reload, theme/bops position persistence, keyboard controls, reduced motion, resize, mobile touch, collision avoidance, notification dedup and DND. Only mark voice supported if tested on device/browser; otherwise text path remains primary.
