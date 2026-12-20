# Workload optimisation engine | v1.0 specification — TANIN by TANENT

## Intent and algorithm claim
A deterministic, constraint-aware greedy scheduler with optional bounded local improvement in TypeScript, not an LLM, not guaranteed globally optimal. No service dependency. Explain every result with actual calculations. Calculate on the same inputs in demo and live mode. Test before integrating. Disclose that estimated durations and self-reported skills may be wrong; allow edits and re-planning.

## Inputs
Canonical entity shapes in INTEGRATION.md. Consider only accepted eligible team members. Tasks have positive integer durationMinutes, a deadline, priority (1=low, 2=normal, 3=high), required skill levels (1–5), dependency IDs, status and optional locked assignment. A contiguous task fits one available interval in MVP; no automatic splitting. Store all time boundaries as UTC instants with user timezone only for parsing/display; use half-open [start,end) time intervals. Default planning horizon: now to project deadline, user can select visible date range; never schedule beyond min(task dueAt, project deadline, horizon end). Invalid data returns structured validation errors.

## Capacity
For member i:
- Normalize/merge overlapping allowed availability windows, clip to horizon.
- Subtract union of blocked personal time, school/tuition/study commitments and confirmed work from other projects (overlaps counted once). In live team data expose only derived free windows, not private labels.
- Available project capacity C_i = sum lengths of these free windows. Confirmed/locked assignments for THIS project consume space but remain in the numerator; don't subtract them again in C_i. Already completed work is historical (not future capacity); completed predecessors use actual completion timestamps.
- Assigned minutes L_i = planned in-horizon future work for THIS project (fixed plus provisional assignments). Utilisation U_i = 100 * L_i/C_i if C_i > 0. When C_i = 0, show "No available time"; if fixed future minutes > 0, flag conflict/overload, percent null. Overload = max(0, L_i - C_i); local interval collision can exist even if total capacity is sufficient.

## Validation and hard constraints
Unique IDs; all dependencies exist and must form a DAG; positive durations, valid timestamps/ranges, allowed statuses, known member IDs, skill levels 1–5; no duplicated fixed assignment. Reject cyclic or missing dependencies. Never schedule:
- Assignment to pending/declined/expired/nonmember.
- Person missing any mandatory skill threshold.
- Outside available intervals, after deadlines or before predecessor finish.
- Overlapping tasks for the same person.
- Moving completed/in-progress locked work without explicit authorised correction.
- Invisible or impossible locked assignments. Report conflicts and block apply if fixed assignment is invalid, rather than silently removing or moving it.
Completed valid predecessor uses actual completedAt. In-progress work preserves fixed remaining interval if valid; otherwise flag conflict. Tasks with unscheduled prerequisites are unassigned with reason. No pretending an impossible schedule is valid.

## Ranking and assignment
1. Build dependency graph; validate fixed assignments and initialise per-member free timeline. Topological ready set contains tasks whose predecessors are complete or assigned; failed predecessors mark blocked tasks.
2. Pick next ready task: earliest effective deadline, then higher priority (3 before 2 before 1), then stable lexical task ID.
3. For each eligible member, find the earliest feasible contiguous slot >= all predecessor finish times (or horizon start/current instant) and ending <= effective deadline. Remove candidates if no slot or skill mismatch.
4. Compute candidates:
   - S = average of matched required skill proficiency / 5, bounded [0,1]; if no requirements, S=1. Mandatory minima are already enforced.
   - B = 1 - (L_i + task.durationMinutes)/C_i, bounded [0,1]; reward lower projected utilisation. C_i must be positive and projected total <= C_i.
   - E = fraction of available slack remaining after candidate end: clamp((deadlineMs - endMs) / max(deadlineMs - readyMs, 60000), 0, 1).
   - score = 0.45*S + 0.35*B + 0.20*E.
   These weights are initial proposed design choices. Priority influences order, not candidate score. Compare weights against fixtures before claiming improved fairness; do not pretend scores are learned.
5. Choose highest score; tie within 1e-9: earlier completion, lower projected utilisation, lexicographic member ID. Use stable ordering. Commit candidate to the internal simulation only, remove its interval from member timeline, and record explanatory facts.
6. If no candidate, assign no one. Record reason(s), e.g. NO_ELIGIBLE_MEMBER, SKILL_GAP, NO_CONTIGUOUS_SLOT, DEADLINE_CONFLICT, BLOCKED_DEPENDENCY, LOCK_CONFLICT, NO_CAPACITY. Distinguish lack of remaining time from lack of skill; do not invent causal claims.
7. Continue until ready set exhausted; do not drop unknown tasks silently.

### Pseudocode
```text
validated = validate(request)
if invalid: return validation errors
timeline, capacity, fixed = initialize(availability, blocks, lockedTasks)
plan = fixed
for ready task in deterministic deadline/priority order:
    candidates = []
    for accepted member:
        if eligible skills and positive feasible capacity:
            slot = earliestValidSlot(timeline, readyTime, deadline, duration)
            if slot: candidates.add(score(member, slot, task))
    if candidates empty: unassigned(task, reason)
    else: pick best; reserve slot; plan.add(explainableAssignment)
    update readiness of dependents
return metrics, assignments, unassigned, conflicts, requestRevision
```

## Bounded optional improvement
After core tests pass, optional deterministic second pass (e.g. <=100 attempts or <=2 passes over stable tasks/members). Attempt feasible moves of unlocked assignments and retry unassigned tasks. Rebuild/validate resulting dependencies and timeline; reject any new violations. Compare lexicographically: fewer unassigned high-priority tasks, fewer total unassigned tasks, lower max utilisation among positive capacities, lower spread of utilisation, then earlier aggregate finish if still tied. Accept only strictly improved results; preserve fixed/in-progress/completed tasks. If improvement code isn't ready, omit it honestly; greedy baseline remains functional. Never describe output as globally optimal.

## Example (illustrative fixture, not recorded results)
Local working period 09:00–13:00. Accepted members:
- A: frontend level 5, available 09:00–11:00 (120 min).
- B: frontend level 4, backend level 5, available 09:00–13:00 (240 min).
- C: presentation level 5, available 11:00–13:00 (120 min).
Tasks in order:
- T1 Frontend, 120min, frontend>=3, due 11:00. Both A and B eligible; at 09:00 their finish is 11:00, score A=.45, B=.45*.8+.35*.5=.535. B wins.
- T2 Backend, 120min, backend>=4, also due 11:00, same priority; independent of T1. B only, now booked until 11:00, so UNASSIGNED.
- T3 Presentation, 60min, presentation>=3, due 13:00. Requires T2. Unassigned due to blocked prerequisite.
A feasible alternative exists: move T1 to A 09:00–11:00, retry T2 on B 09:00–11:00, then schedule T3 on C 11:00–12:00. A bounded improvement can evaluate a move together with retries of the unassigned tasks and accept the joint plan. If that improvement isn't implemented, honestly report the greedy unassigned tasks; do not claim no solution exists globally. Separately test an actually impossible chain and uneven baseline assignments.

## Rebalance and UI
Request revision includes profile availability, tasks, memberships and existing assignments. Editing exam dates, task duration, member availability or due date invalidates stale preview. Show current and proposed plan, changed owners/times, reasons, unassigned and conflicts, assumptions, utilisation. Confirm before apply; live backend checks role and revision, revalidates plan in transaction. No automatic removal of accepted members or overwrite of completed tasks. Preview can temporarily block a member or shorten deadline; discard scenario or explicitly apply supported changes.

## Evidence and evaluation
Use multiple deterministic synthetic test cases with same task/availability inputs: compare naive round-robin assignment (report all violated constraints, don't label as feasible), greedy constraint-aware scheduler and optional improved scheduler. Metrics: tasks feasible/unassigned; mandatory skill matches; violations; overloaded members/minutes; max utilisation; utilisation spread across positive-capacity members; runtime measured across several runs (note device and fixture size). Also show a baseline in which assignments are manually skewed. Do not claim percentages or win-rate before measurements. A fair distribution is not necessarily identical hours — equal proportions of available capacity are more relevant. Show algorithm version and fixture data in report.
