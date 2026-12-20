import { describe, expect, it } from "vitest";
import { toPlanRequest } from "@/core/domain/planning";
import { PlanRequestSchema } from "@/core/domain/schemas";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const seed = createDemoSeed({ now: NOW });

describe("toPlanRequest", () => {
  const result = toPlanRequest(seed, DEMO_IDS.physicsTeam, NOW.toISOString());

  it("builds a request that satisfies the PlanRequest contract", () => {
    expect(result.ok).toBe(true);
    if (result.ok) expect(PlanRequestSchema.safeParse(result.value).success).toBe(true);
  });

  it("includes accepted members only (pending Kabir is excluded)", () => {
    if (!result.ok) throw new Error("expected ok");
    const ids = result.value.members.map((m) => m.id);
    expect(ids).toContain(DEMO_IDS.riya);
    expect(ids).not.toContain(DEMO_IDS.kabir);
  });

  it("passes blocked time as bare intervals with no private labels", () => {
    if (!result.ok) throw new Error("expected ok");
    const blocked = result.value.members.flatMap((m) => m.blockedWindows);
    expect(blocked.length).toBeGreaterThan(0);
    for (const w of blocked) expect(Object.keys(w).sort()).toEqual(["end", "start"]);
    expect(JSON.stringify(result.value)).not.toMatch(/tuition|exam|study/i);
  });

  it("only includes tasks from the team's project", () => {
    if (!result.ok) throw new Error("expected ok");
    const team = seed.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!;
    expect(result.value.tasks.length).toBeGreaterThan(0);
    expect(result.value.tasks.every((t) => t.projectId === team.projectId)).toBe(true);
  });

  it("plans from now until the project deadline", () => {
    if (!result.ok) throw new Error("expected ok");
    const team = seed.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!;
    expect(result.value.horizon).toEqual({ start: NOW.toISOString(), end: team.dueAt });
    expect(result.value.revision).toBe(team.revision);
  });

  it("carries the project's persisted assignments as currentAssignments", () => {
    if (!result.ok) throw new Error("expected ok");
    const ids = (result.value.currentAssignments ?? []).map((a) => a.taskId).sort();
    expect(ids).toEqual([DEMO_IDS.taskData, DEMO_IDS.taskPrototype, DEMO_IDS.taskResearch].sort());
  });

  it("returns a structured error for an unknown team", () => {
    const missing = toPlanRequest(seed, "nope", NOW.toISOString());
    expect(missing.ok).toBe(false);
  });

  it("returns a structured error when the project deadline has passed", () => {
    const late = toPlanRequest(seed, DEMO_IDS.physicsTeam, "2030-01-01T00:00:00.000Z");
    expect(late.ok).toBe(false);
    if (!late.ok) expect(late.errors[0]!.code).toBe("HORIZON_ENDED");
  });
});
