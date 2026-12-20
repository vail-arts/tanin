/**
 * Simple project templates. A template only suggests steps; the student confirms every row (title, duration,
 * skill and level, include or not) before tasks exist, and the engine plans from those confirmed values.
 */
import type { Task } from "./types";

export interface TemplateStep {
  readonly key: string;
  readonly title: string;
  /** Suggested length in minutes; the student changes it before saving. */
  readonly minutes: number;
  readonly skill?: string;
  /** Keys of earlier steps this one needs. */
  readonly after: readonly string[];
  /** Where in the project timeline the step should be finished, 0..1 of the time to the deadline. */
  readonly by: number;
}

export interface ProjectTemplate {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly steps: readonly TemplateStep[];
}

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: "science",
    name: "Science experiment",
    description: "Plan, build, measure, analyse and present.",
    steps: [
      { key: "research", title: "Background research", minutes: 60, skill: "research", after: [], by: 0.25 },
      { key: "build", title: "Build the setup", minutes: 120, skill: "electronics", after: ["research"], by: 0.5 },
      { key: "measure", title: "Run the experiment and record readings", minutes: 90, after: ["build"], by: 0.65 },
      { key: "analyse", title: "Analyse the data", minutes: 90, skill: "data-analysis", after: ["measure"], by: 0.8 },
      { key: "slides", title: "Make the slides", minutes: 60, skill: "presentation", after: ["analyse"], by: 0.92 },
      { key: "rehearse", title: "Rehearse together", minutes: 45, after: ["slides"], by: 1 },
    ],
  },
  {
    id: "app",
    name: "App or hackathon build",
    description: "Idea, design, build, test and demo.",
    steps: [
      { key: "idea", title: "Pick the idea and scope", minutes: 45, after: [], by: 0.15 },
      { key: "design", title: "Sketch the screens", minutes: 90, skill: "ui-design", after: ["idea"], by: 0.35 },
      { key: "frontend", title: "Build the interface", minutes: 180, skill: "frontend", after: ["design"], by: 0.7 },
      { key: "backend", title: "Build the data and logic", minutes: 180, skill: "backend", after: ["idea"], by: 0.7 },
      { key: "test", title: "Test and fix", minutes: 90, after: ["frontend", "backend"], by: 0.85 },
      { key: "demo", title: "Prepare the demo", minutes: 60, skill: "presentation", after: ["test"], by: 1 },
    ],
  },
  {
    id: "report",
    name: "Research report",
    description: "Read, outline, write, edit and submit.",
    steps: [
      { key: "sources", title: "Collect sources", minutes: 60, skill: "research", after: [], by: 0.25 },
      { key: "outline", title: "Write the outline", minutes: 45, skill: "writing", after: ["sources"], by: 0.4 },
      { key: "draft", title: "Write the draft", minutes: 150, skill: "writing", after: ["outline"], by: 0.75 },
      { key: "visuals", title: "Make charts and figures", minutes: 60, skill: "data-analysis", after: ["sources"], by: 0.75 },
      { key: "edit", title: "Edit and check citations", minutes: 60, after: ["draft", "visuals"], by: 1 },
    ],
  },
];

export interface TemplateRow {
  readonly key: string;
  readonly title: string;
  readonly include: boolean;
  readonly durationMinutes: number;
  readonly skill: string | null;
  readonly minimum: number;
}

export function buildTemplateTasks(
  template: ProjectTemplate,
  rows: readonly TemplateRow[],
  ctx: { projectId: string; projectDueAt: string; nowMs: number; idFor: (key: string) => string },
): Task[] {
  const due = Date.parse(ctx.projectDueAt);
  const span = Math.max(0, due - ctx.nowMs);
  const kept = new Map(rows.filter((r) => r.include && r.title.trim() && r.durationMinutes > 0).map((r) => [r.key, r]));
  // A removed step's dependants inherit its own dependencies, so order is kept without inventing work.
  const depsOf = (key: string, seen = new Set<string>()): string[] => {
    const step = template.steps.find((s) => s.key === key);
    if (!step) return [];
    return step.after.flatMap((d) => (kept.has(d) ? [d] : seen.has(d) ? [] : depsOf(d, new Set([...seen, d]))));
  };
  const out: Task[] = [];
  for (const step of template.steps) {
    const row = kept.get(step.key);
    if (!row) continue;
    // Round each deadline down to the minute; the last step is due with the project.
    const at = step.by >= 1 ? due : Math.floor((ctx.nowMs + span * step.by) / 60_000) * 60_000;
    out.push({
      id: ctx.idFor(step.key),
      projectId: ctx.projectId,
      title: row.title.trim().slice(0, 160),
      durationMinutes: Math.round(row.durationMinutes),
      dueAt: new Date(Math.max(at, ctx.nowMs + 60_000)).toISOString(),
      priority: 2,
      requiredSkills: row.skill ? [{ skillId: row.skill, minimum: Math.min(5, Math.max(1, Math.round(row.minimum))) as 1 | 2 | 3 | 4 | 5 }] : [],
      dependencyIds: [...new Set(depsOf(step.key))].map(ctx.idFor),
      status: "todo",
    });
  }
  return out;
}
