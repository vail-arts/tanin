/**
 * Deterministic synthetic planning requests for baseline comparison and stress tests.
 * Seeded PRNG (mulberry32): the same case always produces the same request. No real people or schedules.
 */
import type { PlanRequest, PlanningMember, Task } from "@/core/domain/types";

export interface SyntheticCase {
  readonly seed: number;
  readonly members: number;
  readonly tasks: number;
  /** Planning horizon in days, starting 2026-12-19 09:00 IST. */
  readonly days: number;
}

const SKILLS = ["frontend", "backend", "python", "research", "writing", "presentation", "design", "electronics"] as const;
const HOUR = 3_600_000;
const MIN = 60_000;
const BASE = Date.parse("2026-12-19T09:00:00+05:30");

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (ms: number) => new Date(ms).toISOString();

export function synthesize(c: SyntheticCase): PlanRequest {
  const r = mulberry32(c.seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const end = BASE + (c.days - 1) * 24 * HOUR + 14 * HOUR; // 23:00 IST on the last day

  const members: PlanningMember[] = [];
  for (let i = 0; i < c.members; i++) {
    const skillIds = new Set<string>();
    const count = int(1, 3);
    while (skillIds.size < count) skillIds.add(pick(SKILLS));
    const availableWindows: { start: string; end: string }[] = [];
    const blockedWindows: { start: string; end: string }[] = [];
    for (let d = 0; d < c.days; d++) {
      if (r() < 0.2) continue; // some days a student has no free time at all
      const startHour = int(7, 11); // 16:00-20:00 IST, as offsets from 09:00
      const s = BASE + d * 24 * HOUR + startHour * HOUR;
      const e = Math.min(s + int(4, 8) * 30 * MIN, BASE + d * 24 * HOUR + 14 * HOUR);
      availableWindows.push({ start: iso(s), end: iso(e) });
      if (r() < 0.3) {
        const bs = s + int(0, 2) * 30 * MIN;
        blockedWindows.push({ start: iso(bs), end: iso(bs + int(1, 2) * 30 * MIN) });
      }
    }
    members.push({
      id: `m${String(i + 1).padStart(2, "0")}`,
      role: i === 0 ? "owner" : "member",
      skills: [...skillIds].sort().map((id) => ({ id, name: id, level: int(1, 5) as 1 | 2 | 3 | 4 | 5 })),
      availableWindows,
      blockedWindows,
    });
  }

  // Most tasks need a skill someone on the team has; a few need one nobody has (real teams hit skill gaps).
  const teamSkills = [...new Set(members.flatMap((m) => m.skills.map((s) => s.id)))].sort();
  const tasks: Task[] = [];
  for (let j = 0; j < c.tasks; j++) {
    const id = `t${String(j + 1).padStart(3, "0")}`;
    const dueDay = int(0, c.days - 1);
    const due = Math.min(BASE + dueDay * 24 * HOUR + int(10, 14) * HOUR, end);
    const deps = j > 0 && r() < 0.3 ? [`t${String(int(1, j)).padStart(3, "0")}`] : [];
    tasks.push({
      id,
      projectId: "synthetic",
      title: `Synthetic task ${j + 1}`,
      durationMinutes: int(2, 8) * 15,
      dueAt: iso(due),
      priority: int(1, 3) as 1 | 2 | 3,
      requiredSkills: r() < 0.7 ? [{ skillId: r() < 0.85 ? pick(teamSkills) : pick(SKILLS), minimum: int(2, 4) as 2 | 3 | 4 }] : [],
      dependencyIds: deps,
      status: "todo",
    });
  }

  return { projectId: "synthetic", revision: 1, projectDueAt: iso(end), horizon: { start: iso(BASE), end: iso(end) }, members, tasks };
}

/** Thirty realistic school teams: 2-8 members, 5-30 tasks, 3-7 day horizons, 2-4 hour free evenings. */
export const REALISTIC_CASES: readonly SyntheticCase[] = Array.from({ length: 30 }, (_, i) => ({
  seed: 1000 + i,
  members: 2 + (i % 7),
  tasks: 5 + ((i * 7) % 26),
  days: 3 + (i % 5),
}));

export const STRESS_CASE: SyntheticCase = { seed: 424242, members: 40, tasks: 300, days: 14 };
