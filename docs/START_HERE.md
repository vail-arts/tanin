# Start here — MG4 build pack — TANIN by TANENT
19 December 2026 · Specification pack v1.1

This is a set of development specifications, not a finished application. Read in order. Keep all specifications in one local TANIN project folder under docs/. Do not build twelve disconnected projects.

## To Claude Code
Create a fresh local project folder named tanin for MG4, extract this ZIP, and place these files in docs/. Do not create, initialise, connect or publish a Git/GitHub repository. Work through numbered source ZIP checkpoints. The teammate will create the repository only after the final verified code is ready. If only individual files can be attached, upload the relevant files for the current phase first. Keep the files intact; do not replace the technical decisions with a generic project-manager template.

## Read order
1. MASTER_SPEC.md — purpose, scope, product rules.
2. SYSTEM_ARCHITECTURE.md — lightweight architecture.
3. WORKLOAD_ENGINE.md and INTEGRATION.md — highest-priority algorithm and contracts.
4. DESIGN_SYSTEM.md and UI_UX_FLOW.md — interaction and presentation.
5. BOPS_SPEC.md — non-LLM companion and exact commands.
6. BACKEND_SPEC.md — demo and authenticated collaboration.
7. TESTING.md — acceptance gates.
8. DEV_LOG.md — actual development evidence; update after each phase.
9. DELIVERY.md — deployment, packaging, PDF/video.
10. BUILD_PHASES.md — stepwise copyable prompts for Claude/Codex.
11. DEMO_FIXTURES.md and WORKLOAD_FIXTURES.json — synthetic demo scenarios and fixed test inputs.

The master specification governs scope; module specifications govern details. If a later document refines the earlier architecture, adopt the more specific rule (especially the workload engine and data contracts). If conflicting technical requirements cannot be reconciled, report them, propose a resolution and ask before changing interfaces.

## Model allocation (practical suggestions, availability varies)
- Claude Opus: design reasoning, architecture review, difficult BOPS motion.
- Claude Sonnet: implementation of scoped UI, routine feature work.
- Codex / ChatGPT with high reasoning: workload engine, integration, security review, tests.
- Reserve the most capable/expensive mode for hard faults; do not re-send every large asset on every iteration.

## First message to Claude
Read MASTER_SPEC.md, SYSTEM_ARCHITECTURE.md, INTEGRATION.md and the Phase 1 section in BUILD_PHASES.md. Establish the foundation only, in a local project folder. Do not create a repository or push to GitHub. Do not build the whole application in one pass. Preserve the agreed contracts, use a separate demo adapter, and show the build/typecheck/test results. Record actual work in DEV_LOG.md. Ask about missing assets or credentials rather than pretending they exist.

## Final deliverable
One working TANIN web app, deployed publicly with a no-login isolated demo. Code and source assets are versioned honestly using the development log and ZIP checkpoints; the teammate creates the GitHub repository at the end. Aim for a compact source ZIP; dependency installation and deployment bundle sizes are separate. Never falsify timestamps or claim pre-existing assets were newly created. Confirm organiser policy before reuse.
