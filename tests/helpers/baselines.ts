import type { Assignment, PlanRequest } from "@/core/domain/types";

/**
 * "Manually skewed" baseline (WORKLOAD_ENGINE.md, Evidence): every open task goes to the member with the most
 * skills, back to back from their first free minute. Models one capable student doing everything.
 */
export function skewedManual(req: PlanRequest): Assignment[] {
  const members = [...req.members].sort((a, b) => b.skills.length - a.skills.length || a.id.localeCompare(b.id));
  const who = members[0];
  if (!who) return [];
  const firstFree = who.availableWindows.map((w) => Date.parse(w.start)).sort((a, b) => a - b)[0];
  let cursor = Math.max(Date.parse(req.horizon.start), firstFree ?? Date.parse(req.horizon.start));
  return [...req.tasks]
    .filter((t) => t.status !== "done" && !t.lockedAssignment)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => {
      const start = cursor;
      cursor += t.durationMinutes * 60_000;
      return { taskId: t.id, memberId: who.id, start: new Date(start).toISOString(), end: new Date(cursor).toISOString(), locked: false, reasonCodes: ["SKEWED_MANUAL"] };
    });
}
