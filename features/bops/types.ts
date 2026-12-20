/**
 * BOPS companion state contract (docs/BOPS_SPEC.md, SYSTEM_ARCHITECTURE.md section 7).
 * Phase 1: types only. The state machine, avatar and press-and-hold input are Phase 4.
 * No BOPS assets have been supplied; see public/bops/README.md.
 */
export type BopsPrimaryState = "idle" | "hover" | "listening" | "processing" | "responding";
export type BopsOverlayState = "notification" | "focus" | "celebration" | "concern" | "error" | "minimized" | "quiet";

/** Event priority, highest first: mic/direct action > conflict/error and requested response > invitations/reminders > celebration > idle. */
export const BOPS_EVENT_PRIORITY = ["direct_action", "error_or_response", "reminder", "celebration", "idle"] as const;
export type BopsEventPriority = (typeof BOPS_EVENT_PRIORITY)[number];

export type BopsEvent =
  | { type: "POINTER_ENTER" }
  | { type: "POINTER_LEAVE" }
  | { type: "HOLD_START" }
  | { type: "HOLD_END"; transcript?: string }
  | { type: "HOLD_CANCEL" }
  | { type: "COMMAND_SUBMITTED"; text: string }
  | { type: "RESULT_READY" }
  | { type: "DISMISS" }
  | { type: "PERMISSION_DENIED" }
  | { type: "NOTIFY"; eventKey: string; priority: BopsEventPriority };

export type { BopsSettings, Timer } from "@/core/domain/types";
