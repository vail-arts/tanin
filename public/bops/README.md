# BOPS assets

BOPS is drawn in code, so this folder holds no image or animation files.

The character comes from the team's TAIVYN project. Its source is `features/bops/sprite.ts`, ported from
`TAIVYN-AI/src/bops/sprite.ts`, which the team supplied on 2026-12-19. TANIN adds colour tones and the hat, glasses
and headphones layers on top. `docs/DEV_LOG.md` records where everything came from.

Some parts of TAIVYN's BOPS were left out on purpose because TANIN's spec rules them out. These are the MediaPipe
camera and gesture models, face presence, the "Hey, BOPS" wake word and the TAIVYN T1 model answers.
