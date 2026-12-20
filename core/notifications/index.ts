/**
 * Notification contract. Records are written only after a committed change; (recipientId, eventKey) is
 * unique so repeats are idempotent. Delivery state is reported only when a configured channel confirms it.
 * Phase 1: types only (demo is in-app; no push or email exists in this build).
 */
export type { Notification, NotificationEventType } from "@/core/domain/types";

export type DeliveryChannel = "in_app" | "push" | "email";
export type DeliveryState = "disabled" | "unsupported" | "queued" | "sent" | "failed";

/** Channels available in this build. Push and email are not configured and must never report "sent". */
export const CHANNEL_AVAILABILITY: Readonly<Record<DeliveryChannel, "available" | "not_configured">> = {
  in_app: "available",
  push: "not_configured",
  email: "not_configured",
};
