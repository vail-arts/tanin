import type { Notification } from "@/core/domain/types";

export const CATEGORIES = [
  { key: "all", label: "All" },
  { key: "invites", label: "Invitations" },
  { key: "teams", label: "Teams" },
  { key: "messages", label: "Messages" },
  { key: "class", label: "Class" },
  { key: "reminders", label: "Reminders" },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export function categoryOf(t: Notification["eventType"]): Exclude<CategoryKey, "all"> {
  switch (t) {
    case "invitation_received":
    case "invitation_accepted":
    case "invitation_expired":
      return "invites";
    case "message_received":
      return "messages";
    case "announcement_added":
    case "announcement_confirmed":
    case "announcement_changed":
    case "exam_upcoming":
      return "class";
    case "timer_finished":
    case "reminder_due":
      return "reminders";
    default:
      return "teams";
  }
}

/** Unread count per category, including "all". */
export function unreadByCategory(list: readonly Notification[]): Record<CategoryKey, number> {
  const out: Record<CategoryKey, number> = { all: 0, invites: 0, teams: 0, messages: 0, class: 0, reminders: 0 };
  for (const n of list) {
    if (n.readAt) continue;
    out.all++;
    out[categoryOf(n.eventType)]++;
  }
  return out;
}
