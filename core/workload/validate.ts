/**
 * Full request validation: schema shape first, then referential rules from WORKLOAD_ENGINE.md
 * (unique IDs, same project, dependencies exist and form a DAG, current assignments reference known tasks).
 * Invalid input returns structured errors and never a partial plan.
 */
import type { Result, ValidationError } from "@/core/domain/result";
import { PlanRequestSchema } from "@/core/domain/schemas";
import type { PlanRequest } from "@/core/domain/types";
import { parseWith } from "@/core/domain/validation";

export function validateRequest(input: unknown): Result<PlanRequest, ValidationError> {
  const parsed = parseWith(PlanRequestSchema, input);
  if (!parsed.ok) return parsed;
  const req = parsed.value;
  const errors: ValidationError[] = [];
  const err = (code: string, path: string, message: string) => errors.push({ code, path, message });

  const memberIds = new Set<string>();
  req.members.forEach((m, i) => {
    if (memberIds.has(m.id)) err("DUPLICATE_MEMBER", `members.${i}.id`, `Member ${m.id} appears more than once`);
    memberIds.add(m.id);
  });

  const taskIds = new Set<string>();
  req.tasks.forEach((t, i) => {
    if (taskIds.has(t.id)) err("DUPLICATE_TASK", `tasks.${i}.id`, `Task ${t.id} appears more than once`);
    taskIds.add(t.id);
    if (t.projectId !== req.projectId) err("PROJECT_MISMATCH", `tasks.${i}.projectId`, `Task ${t.id} belongs to another project`);
  });

  req.tasks.forEach((t, i) => {
    t.dependencyIds.forEach((d, j) => {
      if (!taskIds.has(d)) err("MISSING_DEPENDENCY", `tasks.${i}.dependencyIds.${j}`, `Task ${t.id} depends on unknown task ${d}`);
    });
  });

  // Cycle detection (iterative DFS, deterministic order).
  if (!errors.some((e) => e.code === "MISSING_DEPENDENCY" || e.code === "DUPLICATE_TASK")) {
    const deps = new Map(req.tasks.map((t) => [t.id, [...t.dependencyIds].sort()]));
    const state = new Map<string, 0 | 1 | 2>();
    const visit = (start: string): string[] | null => {
      const stack: { id: string; next: number }[] = [{ id: start, next: 0 }];
      const path: string[] = [start];
      state.set(start, 1);
      while (stack.length) {
        const top = stack[stack.length - 1]!;
        const list = deps.get(top.id) ?? [];
        if (top.next >= list.length) {
          state.set(top.id, 2);
          stack.pop();
          path.pop();
          continue;
        }
        const d = list[top.next++]!;
        const s = state.get(d) ?? 0;
        if (s === 1) return [...path.slice(path.indexOf(d)), d];
        if (s === 0) {
          state.set(d, 1);
          stack.push({ id: d, next: 0 });
          path.push(d);
        }
      }
      return null;
    };
    for (const id of [...deps.keys()].sort()) {
      if ((state.get(id) ?? 0) !== 0) continue;
      const cycle = visit(id);
      if (cycle) {
        err("DEPENDENCY_CYCLE", "tasks", `Dependency cycle: ${cycle.join(" -> ")}`);
        break;
      }
    }
  }

  const assigned = new Set<string>();
  (req.currentAssignments ?? []).forEach((a, i) => {
    if (!taskIds.has(a.taskId)) err("UNKNOWN_TASK", `currentAssignments.${i}.taskId`, `Assignment for unknown task ${a.taskId}`);
    if (assigned.has(a.taskId)) err("DUPLICATE_ASSIGNMENT", `currentAssignments.${i}.taskId`, `Task ${a.taskId} is assigned twice`);
    assigned.add(a.taskId);
  });

  return errors.length ? { ok: false, errors } : { ok: true, value: req };
}
