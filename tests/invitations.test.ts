import { describe, expect, it } from "vitest";
import { effectiveInvitationStatus } from "@/core/domain/invitations";
import type { Invitation } from "@/core/domain/types";

const inv: Invitation = {
  id: "inv1",
  teamId: "team1",
  senderId: "a",
  recipientId: "b",
  purpose: "Slides",
  createdAt: "2026-12-19T03:00:00.000Z",
  expiresAt: "2026-12-19T15:00:00.000Z",
  status: "pending",
};

describe("effectiveInvitationStatus", () => {
  it("stays pending before the expiry instant", () => {
    expect(effectiveInvitationStatus(inv, Date.parse("2026-12-19T14:59:59.999Z"))).toBe("pending");
  });

  it("is expired at exactly the expiry instant (the expiry instant itself is invalid)", () => {
    expect(effectiveInvitationStatus(inv, Date.parse("2026-12-19T15:00:00.000Z"))).toBe("expired");
  });

  it("never changes a decided invitation", () => {
    expect(effectiveInvitationStatus({ ...inv, status: "accepted" }, Date.parse("2027-01-01T00:00:00Z"))).toBe("accepted");
    expect(effectiveInvitationStatus({ ...inv, status: "declined" }, Date.parse("2027-01-01T00:00:00Z"))).toBe("declined");
  });
});
