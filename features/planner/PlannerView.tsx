"use client";

import { useNow } from "@/features/workspace/hooks";
import { PageHeader } from "@/features/workspace/ui";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { ExamsPanel, SubjectsPanel } from "./Academics";
import { TaskList } from "./TaskList";
import { WeekPanel } from "./WeekPanel";

export function PlannerView() {
  const now = useNow();
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader title="Planner" description="Your tasks, chapters, exams and the time you can give to projects." />
      <WorkspaceGate>
        {(ws, adapter) =>
          now === null ? null : (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <div className="flex min-w-0 flex-col gap-4">
                  <TaskList ws={ws} adapter={adapter} now={now} />
                  <WeekPanel ws={ws} adapter={adapter} now={now} />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <ExamsPanel ws={ws} adapter={adapter} now={now} />
                  <SubjectsPanel ws={ws} adapter={adapter} />
                </div>
              </div>
            </div>
          )
        }
      </WorkspaceGate>
    </div>
  );
}
