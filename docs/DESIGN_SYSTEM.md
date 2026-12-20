# Design system — monochrome digital notebook — TANIN by TANENT

## Intent
Restrained neo-brutalism, Swiss/editorial typography and digital stationery. Minimal, professional student web app with playful interaction only where useful. Distinct identity; TANENT-inspired neutral palette but not a replica of TANENT, LinkedIn, Instagram or another app. Avoid generic AI aesthetics: neon, glass everywhere, pink, oversaturated gradients, excessive rounded cards, empty badges, ornamental numbers, duplicate headings, unnecessary marketing copy, icons with no labels, random effects and always-visible features.

## Branding
Use **TANIN** in uppercase for the product wordmark, with the same exact font as the existing TAIVYN wordmark. Use the actual user-provided, permitted font file or verified family; the font file is not included here and its identity is unconfirmed. Do not call Geist the TAIVYN font unless verified. Geist/Geist Mono remain the UI fonts. Wordmark usage: TANIN, with small "by TANENT" secondary attribution where useful. Do not over-brand every widget or invent a final logo.

## Tokens (CSS variables; use consistently)
| Token | Light | Dark |
|---|---|---|
| app background | #F5F5F5 | #080808 |
| canvas | #FAFAFA | #101010 |
| surface | #FFFFFF | #141414 |
| text | #101010 | #F5F5F5 |
| muted text | #666666 | #A7ADB8 |
| border | #D4D4D4 | #333333 |
| dot | #C4C4C4 | #373737 |
| focus | #101010 | #F5F5F5 |
| success | #286247 | #89CBA9 |
| amber warning | #8A5A13 | #E2B66F |
| red risk | #9C3434 | #F0A3A3 |

Status colors paired with icon and text; do not rely on colour alone. Validate contrast in actual components (not on raw palette alone). Use Geist for body/headlines, Geist Mono for numeric timer/time labels (local or efficiently loaded if licensed). Optional handwritten font only on user note titles. Base text 14–16px; mobile 16px form text; headings 20–32px; clear line height. Spacing scale 4, 8, 12, 16, 24, 32, 48. Small rounded corners 4–8px, 12px at most for larger surfaces. Thin 1px borders; offset 2–3px hard shadow only for selected/pressed emphasis; no aggressive outlines on every card.

## Workspace pattern — user's exact direction
Off-white, evenly spaced tiny grey dots, 1.5px diameter, about 30px pitch. Very faint horizontal AND vertical stroke fragments midway between neighboring dots. Lines fade to transparent on both ends and stop short of dots: no connected squares, no solid lattice. CSS gradients or a small repeating CSS background are preferred over thousands of DOM elements. Aim for ~0.5px strokes with 8–12% ink opacity (adjust on device). Dark mode uses dark canvas and dim dots/lines. Pattern only in editable workspace/canvas, not behind every form or dense table. Widgets use opaque surfaces and clear focus boundaries.

## Navigation and layout
Desktop compact left sidebar (proposed 224px; collapsible to 64px). Profile button top, nav Home, Planner, Teams, Classroom, Calendar, People, More; Settings bottom. One page title and clear primary action. Shared notification and quick search actions. Main workspace four default widgets, add widgets on demand. Avoid endless nested cards. Responsive columns 2–3 desktop, 1 mobile; no horizontal page overflow. Use a compact mobile nav/drawer; bottom safe areas and BOPS collision avoidance. Modal/drawer placement adapts by width. Provide empty states with actual next action and no unnecessary copy.

## Hierarchy per component
- Buttons: primary solid ink, secondary quiet outline, destructive only purposeful. Clear hover/press/focus/loading/disabled states.
- Inputs: visible labels, useful placeholders, validation below. Never depend on placeholders as labels. Keyboard support and appropriate touch targets.
- Widget header: title + menu/reorder controls; content; optional one primary action. Menu: resize, move, collapse, remove, pin; restore/reset. Drag has non-drag keyboard/menu alternative.
- Workload bars: percent, assigned minutes/hours, available capacity and overage. Direct labels; legend only when useful. Baseline vs optimized comparison uses identical scales and units.
- Profiles: focused identity, skill tags and permitted availability; no display of private career goal, exact age or tuition details.
- Notifications: unread state, timestamp, source and actionable destination. Group similar events, no duplicate alerts.
- Forms/overlays: deliberate focus management, Escape to close, clear confirm/cancel; prevent accidental destructive actions.

## Motion
Default light motion; interactive feel, not constant movement. Buttons 100–150ms; overlays 150–200ms; widgets 250–350ms; page transitions about 200–300ms; BOPS reveal 300–500ms; first-run grid/morph transition 600–900ms when device supports. Prefer opacity/transform; no full-screen shuffling on everyday navigation. Respect reduced-motion and power-saver preference; never delay action waiting for animation. Distinct one-time onboarding pixel transition black → white. Optional shader only during onboarding, lazy-load and stop when out of view, static fallback if unavailable. No fake loading screen. Show actual minimal progress/error state for real work. Avoid heavy autoplay media.

## Theme
Auto theme default light 06:00–22:00 and dark 22:00–06:00 in chosen timezone; allow custom schedule, light/dark/system/auto override. Calculate on startup and resume; store preference; avoid initial flash. Night mode exact time defaults are proposals (6am day starts). Canvas, BOPS, accessories and charts share theme variables. No forced theme override when student chooses manual theme.

## User-provided component references (adapt, don't blindly copy)
- Profile browsing: https://21st.dev/@ruixen.ui/components/coverflow-carousel — selectively for teammate discovery/preview; retain list/search view, keyboard/touch access, reduced motion.
- Onboarding: https://21st.dev/@designeryue/components/shader-b3e94fd7 — adapt monochrome/silver, stop shader after onboarding, fallback.
- Check source/license and actual dependencies before adding any reference source; implement original lightweight alternatives when reuse is not allowed.

## Claude skill references
Use only where available, and only relevant to current phase. Verify third-party install source; don't install blindly.
- UI UX Pro Max: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- Anthropic frontend-design: https://github.com/anthropics/skills/tree/main/skills/frontend-design
- Impeccable: https://github.com/pbakaus/impeccable (layout, distillation, motion, critique, polish)
- Vercel agent skills: https://github.com/vercel-labs/agent-skills (performance and web UX)
- Anthropic testing: https://github.com/anthropics/skills/tree/main/skills/webapp-testing
- Superpowers: https://github.com/obra/superpowers (testing/verification, targeted debugging)

## Visual verification
Review 360, 390, 768, 1280, 1440px widths; light/dark; keyboard and touch. Check long student names, empty states, long task titles, tags, dense timetable, BOPS popover and reduced motion. No overlap, clipped text, off-screen dialog, illegible colors, or persistent expensive animation. Prioritize the team workload screen and daily actions over decorative visual complexity.
