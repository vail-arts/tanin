/**
 * Route map and deep-link helper. Demo and live navigation live in separate namespaces
 * (/demo/... and /app/...). Entity ids are always URI-encoded.
 */
import type { AppMode, WorkspaceSnapshot } from "@/core/domain/types";
export { isSafeExternalUrl, isSafeInternalPath } from "@/core/domain/urls";

export type SectionKey =
  | "home"
  | "planner"
  | "teams"
  | "team"
  | "classroom"
  | "calendar"
  | "people"
  | "messages"
  | "opportunities"
  | "settings"
  | "notifications";

const BASE: Record<AppMode, string> = { demo: "/demo", local: "/app", live: "/app" };
const STATIC_PATHS: Record<Exclude<SectionKey, "team" | "classroom">, string> = {
  home: "",
  planner: "/planner",
  teams: "/teams",
  calendar: "/calendar",
  people: "/people",
  messages: "/messages",
  opportunities: "/opportunities",
  settings: "/settings",
  notifications: "/notifications",
};

export const PUBLIC_ROUTES = { entry: "/", onboarding: "/onboarding" } as const;

export function routeFor(mode: AppMode, section: SectionKey, id?: string): string {
  const base = BASE[mode];
  if (section === "team" || section === "classroom") {
    if (!id) throw new Error(`Route "${section}" needs an id`);
    return `${base}/${section === "team" ? "teams" : "classroom"}/${encodeURIComponent(id)}`;
  }
  return `${base}${STATIC_PATHS[section]}`;
}

export type NavIcon = "home" | "planner" | "teams" | "classroom" | "calendar" | "people" | "chat" | "more" | "settings";

export interface NavItem {
  readonly label: string;
  readonly section: SectionKey;
  readonly icon: NavIcon;
  /** Shown in the compact mobile bar; the rest live in the drawer. */
  readonly essential: boolean;
}

/** Primary navigation in the order given by DESIGN_SYSTEM.md. "More" holds opportunities and tools. */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: "Home", section: "home", icon: "home", essential: true },
  { label: "Planner", section: "planner", icon: "planner", essential: true },
  { label: "Teams", section: "teams", icon: "teams", essential: true },
  { label: "Classroom", section: "classroom", icon: "classroom", essential: false },
  { label: "Calendar", section: "calendar", icon: "calendar", essential: true },
  { label: "People", section: "people", icon: "people", essential: false },
  { label: "Messages", section: "messages", icon: "chat", essential: false },
  { label: "More", section: "opportunities", icon: "more", essential: false },
];

export const SETTINGS_NAV: NavItem = { label: "Settings", section: "settings", icon: "settings", essential: false };

export type DeepLinkTarget = {
  readonly type: "task" | "personalTask" | "team" | "classroom" | "announcement" | "exam" | "event" | "opportunity" | "note" | "direct" | "notification";
  readonly id: string;
};

export type DeepLink = { ok: true; href: string } | { ok: false; reason: "not_found"; backHref: string };

const withQuery = (path: string, key: string, id: string) => `${path}?${key}=${encodeURIComponent(id)}`;

/** Resolve an entity to a safe in-app destination, or a not-found state with a back route. */
export function resolveDeepLink(mode: AppMode, target: DeepLinkTarget, ws: WorkspaceSnapshot): DeepLink {
  const r = (section: SectionKey, id?: string) => routeFor(mode, section, id);
  const missing = (back: string): DeepLink => ({ ok: false, reason: "not_found", backHref: back });
  switch (target.type) {
    case "task": {
      const task = ws.tasks.find((t) => t.id === target.id);
      const team = task && ws.teams.find((t) => t.projectId === task.projectId);
      return team ? { ok: true, href: withQuery(r("team", team.id), "task", target.id) } : missing(r("teams"));
    }
    case "personalTask":
      return ws.personalTasks.some((t) => t.id === target.id)
        ? { ok: true, href: withQuery(r("planner"), "task", target.id) }
        : missing(r("planner"));
    case "team":
      return ws.teams.some((t) => t.id === target.id) ? { ok: true, href: r("team", target.id) } : missing(r("teams"));
    case "classroom":
      return ws.classrooms.some((c) => c.id === target.id) ? { ok: true, href: r("classroom", target.id) } : missing(r("home"));
    case "announcement": {
      const a = ws.announcements.find((x) => x.id === target.id);
      return a ? { ok: true, href: withQuery(r("classroom", a.classroomId), "announcement", a.id) } : missing(r("home"));
    }
    case "exam":
      return ws.exams.some((e) => e.id === target.id) ? { ok: true, href: withQuery(r("calendar"), "exam", target.id) } : missing(r("calendar"));
    case "event":
      return ws.events.some((e) => e.id === target.id) ? { ok: true, href: withQuery(r("calendar"), "event", target.id) } : missing(r("calendar"));
    case "opportunity":
      return ws.opportunities.some((o) => o.id === target.id)
        ? { ok: true, href: withQuery(r("opportunities"), "item", target.id) }
        : missing(r("opportunities"));
    case "direct":
      return ws.directThreads.some((t) => t.id === target.id && t.memberIds.includes(ws.currentUserId))
        ? { ok: true, href: withQuery(r("messages"), "thread", target.id) }
        : missing(r("messages"));
    case "note":
      return ws.notes.some((n) => n.id === target.id) ? { ok: true, href: withQuery(r("home"), "note", target.id) } : missing(r("home"));
    case "notification": {
      const n = ws.notifications.find((x) => x.id === target.id);
      if (!n) return missing(r("notifications"));
      const kind: DeepLinkTarget["type"] = n.eventType.startsWith("announcement")
        ? "announcement"
        : n.eventType.startsWith("invitation") || n.eventType === "plan_applied" || n.eventType === "overload_detected"
          ? "team"
          : n.eventType === "exam_upcoming"
            ? "exam"
            : n.eventType === "message_received"
              ? "direct"
              : "task";
      const resolved = resolveDeepLink(mode, { type: kind, id: n.entityId }, ws);
      return resolved.ok ? resolved : missing(r("notifications"));
    }
  }
}
