import { describe, expect, it } from "vitest";
import { TaskSchema } from "@/core/domain/schemas";
import { buildTemplateTasks, PROJECT_TEMPLATES } from "@/core/domain/templates";

const NOW = Date.parse("2026-12-19T08:53:00.000Z");
const DUE = "2027-01-09T12:30:00.000Z";

describe("project templates", () => {
  it("offers a few school-project shapes, each with steps that depend only on earlier steps", () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(3);
    for (const t of PROJECT_TEMPLATES) {
      t.steps.forEach((s, i) => s.after.forEach((d) => expect(t.steps.findIndex((x) => x.key === d)).toBeLessThan(i)));
    }
  });

  it("builds valid tasks from the student's confirmed rows only, with deadlines inside the project", () => {
    const tpl = PROJECT_TEMPLATES[0]!;
    const rows = tpl.steps.map((s, i) => ({ key: s.key, title: s.title, include: i !== 1, durationMinutes: s.minutes, skill: s.skill ?? null, minimum: 2 }));
    const tasks = buildTemplateTasks(tpl, rows, { projectId: "project-x", projectDueAt: DUE, nowMs: NOW, idFor: (k) => `task-x-${k}` });
    expect(tasks).toHaveLength(tpl.steps.length - 1);
    for (const t of tasks) {
      expect(TaskSchema.safeParse(t).success).toBe(true);
      expect(Date.parse(t.dueAt)).toBeGreaterThan(NOW);
      expect(Date.parse(t.dueAt)).toBeLessThanOrEqual(Date.parse(DUE));
      // A dependency on a step the student removed is dropped, never invented.
      for (const d of t.dependencyIds) expect(tasks.some((x) => x.id === d)).toBe(true);
    }
  });

  it("uses exactly the durations and skills the student set", () => {
    const tpl = PROJECT_TEMPLATES[0]!;
    const rows = tpl.steps.map((s) => ({ key: s.key, title: `${s.title}!`, include: true, durationMinutes: 45, skill: null, minimum: 1 }));
    const tasks = buildTemplateTasks(tpl, rows, { projectId: "p", projectDueAt: DUE, nowMs: NOW, idFor: (k) => `t-${k}` });
    expect(tasks.every((t) => t.durationMinutes === 45 && t.requiredSkills.length === 0 && t.title.endsWith("!"))).toBe(true);
  });

  it("orders deadlines so a task is never due before the work it depends on", () => {
    const tpl = PROJECT_TEMPLATES[0]!;
    const rows = tpl.steps.map((s) => ({ key: s.key, title: s.title, include: true, durationMinutes: s.minutes, skill: s.skill ?? null, minimum: 2 }));
    const tasks = buildTemplateTasks(tpl, rows, { projectId: "p", projectDueAt: DUE, nowMs: NOW, idFor: (k) => `t-${k}` });
    for (const t of tasks) for (const d of t.dependencyIds) expect(Date.parse(tasks.find((x) => x.id === d)!.dueAt)).toBeLessThanOrEqual(Date.parse(t.dueAt));
  });
});
