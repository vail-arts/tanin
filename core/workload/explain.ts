/**
 * Plain-language explanations built only from computed evidence. Names are supplied by the caller
 * (the engine only knows IDs). No invented causes: each sentence maps to a number or a reason code.
 */
import { formatMinutes } from "@/core/domain/time";
import type { Assignment, PlanRequest } from "@/core/domain/types";
import type { CandidateDiagnostic } from "./engine";

export const REASON_TEXT: Record<string, string> = {
  NO_ELIGIBLE_MEMBER: "No accepted team member can take this task.",
  SKILL_GAP: "No accepted member meets the required skill levels.",
  NO_CAPACITY: "Members with the right skills do not have enough free project time before the deadline.",
  NO_CONTIGUOUS_SLOT: "There is enough free time in total, but no single block is long enough. Tasks are not split.",
  DEADLINE_CONFLICT: "It would only fit after its deadline, or the work it depends on finishes too late.",
  BLOCKED_DEPENDENCY: "A task it depends on could not be scheduled.",
  LOCK_CONFLICT: "A locked assignment prevents it.",
  LOCK_NOT_MEMBER: "It is locked to someone who is not an accepted member.",
  LOCK_SKILL_GAP: "It is locked to a member below the required skill level.",
  LOCK_OUTSIDE_AVAILABILITY: "It is locked outside that member's free project time.",
  LOCK_AFTER_DEADLINE: "It is locked to finish after its deadline.",
  LOCK_OVERLAP: "Two locked tasks overlap for the same member.",
  LOCK_BEFORE_DEPENDENCY: "It is locked to start before the work it depends on finishes.",
  LOCK_DEPENDENCY_UNSCHEDULED: "It is locked, but a task it depends on cannot be scheduled.",
};

export type NameLookup = (memberId: string) => string;

export function explainAssignment(a: Assignment, req: PlanRequest, nameOf: NameLookup, candidates: readonly CandidateDiagnostic[] = []): string[] {
  if (a.locked) return [`Locked to ${nameOf(a.memberId)} by the team. The engine keeps it exactly as set.`];
  const t = req.tasks.find((x) => x.id === a.taskId);
  const m = req.members.find((x) => x.id === a.memberId);
  if (!t || !m || !a.evidence) return [];
  const facts: string[] = [];
  if (t.requiredSkills.length) {
    const parts = t.requiredSkills.map((r) => {
      const s = m.skills.find((x) => x.id === r.skillId);
      return `${s?.name ?? r.skillId} ${s?.level ?? 0}/5 (needs ${r.minimum}+)`;
    });
    facts.push(`${nameOf(m.id)} meets the required skills: ${parts.join(", ")}.`);
  } else {
    facts.push("No specific skill is required.");
  }
  facts.push(`After this task ${nameOf(m.id)} would use ${Math.round(a.evidence.projectedUtilisation * 100)}% of their free project time.`);
  const t0 = Date.parse(a.end);
  const slack = Math.round((Math.min(Date.parse(t.dueAt), Date.parse(req.projectDueAt), Date.parse(req.horizon.end)) - t0) / 60_000);
  facts.push(slack > 0 ? `It finishes ${formatMinutes(slack)} before the deadline.` : "It finishes exactly at the deadline.");
  const others = candidates.filter((c) => c.outcome === "eligible");
  if (a.reasonCodes.includes("IMPROVEMENT_MOVE")) facts.push("Placed here by the improvement pass because it lets more tasks fit or spreads the load more evenly.");
  else if (others.length === 0) facts.push(`${nameOf(m.id)} was the only member who could fit it.`);
  else facts.push(`Score ${a.score?.toFixed(2)} versus ${others.map((c) => `${nameOf(c.memberId)} ${c.score?.toFixed(2)}`).join(", ")} (skill 45%, balance 35%, slack 20%).`);
  return facts;
}

export function explainUnassigned(reasonCodes: readonly string[], candidates: readonly CandidateDiagnostic[], nameOf: NameLookup): string[] {
  const lines = reasonCodes.map((c) => REASON_TEXT[c] ?? c);
  const perMember = candidates.filter((c) => c.outcome === "rejected" && c.reason && c.reason !== "SKILL_GAP");
  for (const c of perMember) lines.push(`${nameOf(c.memberId)}: ${REASON_TEXT[c.reason!] ?? c.reason}`);
  return lines;
}
