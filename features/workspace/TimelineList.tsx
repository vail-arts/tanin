"use client";

import Link from "next/link";
import type { TimelineItem } from "@/core/domain/selectors";
import { formatDate, formatTime } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { hrefForTarget } from "./links";
import { Status } from "./ui";

const KIND_LABEL: Record<TimelineItem["kind"], string> = {
  personal_task: "Due",
  project_task: "Project task due",
  project_work: "Project work",
  commitment: "Commitment",
  exam: "Exam",
  announcement: "Class announcement",
  team_deadline: "Project deadline",
  opportunity: "Opportunity",
  event: "Event",
};

export function TimelineList({ items, ws, showDate = false }: { items: readonly TimelineItem[]; ws: WorkspaceSnapshot; showDate?: boolean }) {
  const tz = ws.timeZone;
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => {
        const href = hrefForTarget(item.target, ws);
        const title = href ? (
          <Link href={href} className="font-medium underline-offset-4 hover:underline">
            {item.title}
          </Link>
        ) : (
          <span className="font-medium">{item.title}</span>
        );
        return (
          <li key={`${item.kind}-${item.id}`} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="w-[5.5rem] shrink-0 pt-0.5 font-mono text-xs leading-5 text-muted">
              {showDate ? <span className="block">{formatDate(item.at, tz, { weekday: undefined })}</span> : null}
              <time dateTime={item.at} className="block whitespace-nowrap">{formatTime(item.at, tz)}</time>
              {item.end ? (
                <time dateTime={item.end} className="block whitespace-nowrap">
                  <span className="sr-only">until </span>–{formatTime(item.end, tz)}
                </time>
              ) : null}
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="block break-words">{title}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                {KIND_LABEL[item.kind]}
                {item.tentative ? <Status tone="warning">Tentative</Status> : null}
                {item.unverified ? <Status tone="warning">Not verified</Status> : null}
                {item.changed ? <Status tone="warning">Date changed</Status> : null}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
