import type { PlanningMember, PlanRequest, Task } from "@/core/domain/types";

/** ISO instant for a local IST wall time on the fixed test day 2026-12-19 (or a later day). */
export const at = (hhmm: string, day = 19) => new Date(`2026-12-${String(day).padStart(2, "0")}T${hhmm}:00+05:30`).toISOString();

export function member(id: string, skills: Record<string, number>, windows: [string, string][], blocked: [string, string][] = []): PlanningMember {
  return {
    id,
    role: "member",
    skills: Object.entries(skills).map(([sid, level]) => ({ id: sid, name: sid, level: level as 1 | 2 | 3 | 4 | 5 })),
    availableWindows: windows.map(([s, e]) => ({ start: at(s), end: at(e) })),
    blockedWindows: blocked.map(([s, e]) => ({ start: at(s), end: at(e) })),
  };
}

export function task(id: string, minutes: number, due: string, opts: Partial<Task> & { skills?: Record<string, number> } = {}): Task {
  const { skills, ...rest } = opts;
  return {
    id,
    projectId: "p",
    title: id,
    durationMinutes: minutes,
    dueAt: at(due),
    priority: 2,
    requiredSkills: Object.entries(skills ?? {}).map(([skillId, minimum]) => ({ skillId, minimum: minimum as 1 | 2 | 3 | 4 | 5 })),
    dependencyIds: [],
    status: "todo",
    ...rest,
  };
}

export function request(members: PlanningMember[], tasks: Task[], opts: Partial<PlanRequest> = {}): PlanRequest {
  return {
    projectId: "p",
    revision: 1,
    projectDueAt: at("23:00"),
    horizon: { start: at("09:00"), end: at("23:00") },
    members,
    tasks,
    ...opts,
  };
}
