"use client";

import Link from "next/link";
import { Suspense } from "react";
import { CalendarView } from "@/features/calendar/CalendarView";
import { ClassroomView } from "@/features/classroom/ClassroomView";
import { HomeView } from "@/features/home/HomeView";
import { NotificationsView } from "@/features/notifications/NotificationsView";
import { OpportunitiesView } from "@/features/opportunities/OpportunitiesView";
import { PeopleView } from "@/features/people/PeopleView";
import { MessagesView } from "@/features/collab/MessagesView";
import { PlannerView } from "@/features/planner/PlannerView";
import { SettingsView } from "@/features/settings/SettingsView";
import { TeamDetailView } from "@/features/teams/TeamDetailView";
import { TeamsView } from "@/features/teams/TeamsView";
import { buttonClass } from "./ui";
import { useRoute } from "./WorkspaceProvider";

function NotFoundView() {
  const route = useRoute();
  return (
    <div className="mx-auto max-w-xl px-4 py-16 md:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
      <p className="mt-2 text-muted">The link may be old, or the item was removed.</p>
      <Link href={route("home")} className={`${buttonClass("primary")} mt-6`}>Back to your desk</Link>
    </div>
  );
}

/** Maps /demo/... and /app/... paths to the same views; the views read their base path from context. */
export function WorkspaceRouter({ slug }: { slug: readonly string[] }) {
  let decoded: string[];
  try { decoded = slug.map(s => decodeURIComponent(s)); }
  catch { return <NotFoundView />; }
  const [a, b, ...rest] = decoded;
  if (rest.length) return <NotFoundView />;
  let view: React.ReactNode;
  if (a === undefined) view = <HomeView />;
  else if (a === "planner" && !b) view = <PlannerView />;
  else if (a === "teams" && !b) view = <TeamsView />;
  else if (a === "teams" && b) view = <TeamDetailView teamId={b} />;
  else if (a === "classroom" && b) view = <ClassroomView classroomId={b} />;
  else if (a === "calendar" && !b) view = <CalendarView />;
  else if (a === "people" && !b) view = <PeopleView />;
  else if (a === "messages" && !b) view = <MessagesView />;
  else if (a === "opportunities" && !b) view = <OpportunitiesView />;
  else if (a === "settings" && !b) view = <SettingsView />;
  else if (a === "notifications" && !b) view = <NotificationsView />;
  else view = <NotFoundView />;
  return <Suspense>{view}</Suspense>;
}
