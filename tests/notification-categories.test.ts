import { describe, expect, it } from "vitest";
import { categoryOf, unreadByCategory } from "@/features/notifications/categories";
import type { Notification } from "@/core/domain/types";

const n = (eventType: Notification["eventType"], readAt?: string) => ({ id: eventType, recipientId: "u", eventType, eventKey: eventType, entityId: "e", message: "m", createdAt: "2026-12-19T10:00:00.000Z", ...(readAt ? { readAt } : {}) }) as Notification;

describe("notification categories", () => {
  it("files every event type under one category", () => {
    expect(categoryOf("invitation_received")).toBe("invites");
    expect(categoryOf("message_received")).toBe("messages");
    expect(categoryOf("announcement_changed")).toBe("class");
    expect(categoryOf("timer_finished")).toBe("reminders");
    expect(categoryOf("overload_detected")).toBe("teams");
    expect(categoryOf("task_comment")).toBe("teams");
  });
  it("counts only unread items", () => {
    const c = unreadByCategory([n("message_received"), n("task_due"), n("exam_upcoming", "2026-12-19T11:00:00.000Z")]);
    expect(c).toEqual({ all: 2, invites: 0, teams: 1, messages: 1, class: 0, reminders: 0 });
  });
});
