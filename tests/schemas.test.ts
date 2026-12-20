import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CommandResultSchema,
  InvitationSchema,
  PlanRequestSchema,
  SkillSchema,
  TaskSchema,
  TimeWindowSchema,
  WidgetLayoutSchema,
} from "@/core/domain/schemas";
import { parseWith } from "@/core/domain/validation";

const baseTask = {
  id: "t1",
  projectId: "p1",
  title: "Prototype",
  durationMinutes: 90,
  dueAt: "2026-12-20T15:30:00Z",
  priority: 2,
  requiredSkills: [{ skillId: "frontend", minimum: 3 }],
  dependencyIds: [],
  status: "todo",
};

describe("TaskSchema", () => {
  it("accepts a valid task", () => {
    expect(TaskSchema.safeParse(baseTask).success).toBe(true);
  });

  it("rejects zero, negative and fractional durations", () => {
    for (const durationMinutes of [0, -30, 1.5]) {
      expect(TaskSchema.safeParse({ ...baseTask, durationMinutes }).success).toBe(false);
    }
  });

  it("rejects priorities outside 1..3", () => {
    expect(TaskSchema.safeParse({ ...baseTask, priority: 4 }).success).toBe(false);
  });

  it("rejects a task that depends on itself", () => {
    expect(TaskSchema.safeParse({ ...baseTask, dependencyIds: ["t1"] }).success).toBe(false);
  });
});

describe("SkillSchema", () => {
  it("only allows integer levels 1 to 5", () => {
    expect(SkillSchema.safeParse({ id: "x", name: "X", level: 5 }).success).toBe(true);
    expect(SkillSchema.safeParse({ id: "x", name: "X", level: 6 }).success).toBe(false);
    expect(SkillSchema.safeParse({ id: "x", name: "X", level: 0 }).success).toBe(false);
  });
});

describe("TimeWindowSchema", () => {
  it("requires end strictly after start", () => {
    expect(TimeWindowSchema.safeParse({ start: "2026-12-19T10:00:00Z", end: "2026-12-19T10:00:00Z" }).success).toBe(false);
    expect(TimeWindowSchema.safeParse({ start: "2026-12-19T11:00:00Z", end: "2026-12-19T10:00:00Z" }).success).toBe(false);
  });

  it("rejects timestamps without an offset", () => {
    expect(TimeWindowSchema.safeParse({ start: "2026-12-19T10:00:00", end: "2026-12-19T11:00:00Z" }).success).toBe(false);
  });
});

describe("InvitationSchema", () => {
  const invitation = {
    id: "inv1",
    teamId: "team1",
    senderId: "a",
    recipientId: "b",
    purpose: "Presentation and coordination",
    createdAt: "2026-12-19T03:00:00.000Z",
    expiresAt: "2026-12-19T15:00:00.000Z",
    status: "pending",
  };

  it("accepts expiry exactly 12 hours after creation", () => {
    expect(InvitationSchema.safeParse(invitation).success).toBe(true);
  });

  it("rejects any other expiry window", () => {
    expect(InvitationSchema.safeParse({ ...invitation, expiresAt: "2026-12-19T16:00:00.000Z" }).success).toBe(false);
  });

  it("rejects inviting yourself", () => {
    expect(InvitationSchema.safeParse({ ...invitation, recipientId: "a" }).success).toBe(false);
  });
});

describe("CommandResultSchema", () => {
  it("rejects action routes that leave the app", () => {
    const result = { kind: "info", message: "x", actions: [{ label: "Open", route: "https://evil.example" }] };
    expect(CommandResultSchema.safeParse(result).success).toBe(false);
  });

  it("accepts safe in-app routes", () => {
    const result = { kind: "info", message: "x", actions: [{ label: "Open", route: "/demo/planner" }] };
    expect(CommandResultSchema.safeParse(result).success).toBe(true);
  });
});

describe("WidgetLayoutSchema", () => {
  it("rejects unknown widget types", () => {
    const layout = { widgetId: "w1", type: "crypto_ticker", order: 0, gridSpan: 1, collapsed: false, settings: {} };
    expect(WidgetLayoutSchema.safeParse(layout).success).toBe(false);
  });
});

describe("PlanRequestSchema against docs/WORKLOAD_FIXTURES.json", () => {
  const raw = JSON.parse(readFileSync(new URL("../docs/WORKLOAD_FIXTURES.json", import.meta.url), "utf8")) as {
    fixtures: { id: string; request: unknown }[];
  };

  it.each(raw.fixtures.map((f) => [f.id, f.request] as const))("fixture %s has a valid request shape", (_id, request) => {
    expect(PlanRequestSchema.safeParse(request).success).toBe(true);
  });
});

describe("parseWith", () => {
  it("returns structured validation errors with paths instead of throwing", () => {
    const result = parseWith(TaskSchema, { ...baseTask, durationMinutes: 0, title: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const paths = result.errors.map((e) => e.path);
      expect(paths).toContain("durationMinutes");
      expect(paths).toContain("title");
      for (const e of result.errors) {
        expect(e.code).toBeTypeOf("string");
        expect(e.message).toBeTypeOf("string");
      }
    }
  });

  it("returns the parsed value on success", () => {
    const result = parseWith(TaskSchema, baseTask);
    expect(result.ok && result.value.id).toBe("t1");
  });
});
