"use client";

import { useMemo, useState } from "react";
import type { PlanRequest } from "@/core/domain/types";
import { calculatePlan } from "@/core/workload";
import { applyWhatIf } from "@/core/workload/app";

const hour = { start: "2030-01-01T17:00:00Z", end: "2030-01-01T18:00:00Z" };
const example: PlanRequest = {
  projectId: "example", revision: 1, horizon: hour, projectDueAt: hour.end,
  members: ["a", "b"].map(id => ({ id, role: "member", skills: [], availableWindows: [hour], blockedWindows: [] })),
  tasks: [40, 30].map((durationMinutes, i) => ({
    id: String(i), projectId: "example", title: i ? "Slides" : "Research", status: "todo",
    priority: 2, durationMinutes, dueAt: hour.end, requiredSkills: [], dependencyIds: [],
  })),
};

const scenarios = {
  "Both free": {},
  "One away": { unavailableMemberIds: ["b"] },
  "Only 25 minutes": { projectDueAt: "2030-01-01T17:25:00Z" },
};

export function WhatIf() {
  const [choice, choose] = useState<keyof typeof scenarios>("Both free");
  const result = useMemo(() => {
    const req = applyWhatIf(example, scenarios[choice]);
    return req.ok ? calculatePlan(req.value) : req;
  }, [choice]);
  return (
    <details className="mt-5 rounded-2xl border border-dashed border-[#101010] p-3 text-sm">
      <summary className="cursor-pointer font-medium">What if a teammate is away?</summary>
      <p className="mt-3">Try a sample plan. Two students have an hour for 40 minutes of research and 30 minutes of slides. Nothing here changes your schedule.</p>
      <div role="group" aria-label="Sample situation" className="my-3 flex flex-wrap gap-2">
        {(Object.keys(scenarios) as (keyof typeof scenarios)[]).map(key => (
          <button key={key} type="button" aria-pressed={choice === key} onClick={() => choose(key)}
            className="min-h-10 rounded-full border border-[#cfd2d6] px-3 aria-pressed:bg-[#101010] aria-pressed:text-white">{key}</button>
        ))}
      </div>
      <p role="status">{result.ok ? <>
        {result.value.assignments.length} of {example.tasks.length} tasks fit.{" "}
        {example.tasks.map(t => {
          const slot = result.value.assignments.find(a => a.taskId === t.id);
          return <span key={t.id}>{t.title} {slot ? "goes to student " + slot.memberId.toUpperCase() : "stays unassigned"}. </span>;
        })}
      </> : "Could not calculate the example."}</p>
    </details>
  );
}
