import type { Invitation, InvitationStatus } from "./types";
import { toMs } from "./time";

/**
 * Display status of an invitation at a given instant. A pending invitation is expired once now >= expiresAt.
 * In live mode the server makes the authoritative check; this helper only drives local/demo display.
 */
export function effectiveInvitationStatus(inv: Invitation, nowMs: number): InvitationStatus {
  if (inv.status === "pending" && nowMs >= toMs(inv.expiresAt)) return "expired";
  return inv.status;
}
