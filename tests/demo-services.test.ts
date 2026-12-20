import { describe, expect, it } from "vitest";
import { createDemoAdapter } from "@/data/demo/adapter";
import { DEMO_IDS } from "@/data/demo/seed";
import { createMemoryStorage } from "@/data/demo/storage";

const T0 = Date.parse("2026-12-19T08:53:00.000Z");
function make(start = T0) {
  let now = start;
  const adapter = createDemoAdapter({ storage: createMemoryStorage(), now: () => new Date(now) });
  return { adapter, advance: (ms: number) => (now += ms), at: () => now };
}
const H = 3_600_000;

describe("invitations: explicit acceptance, 12 hour expiry", () => {
  it("only the intended recipient can accept; acceptance adds membership and bumps the revision", async () => {
    const { adapter } = make();
    await adapter.load();
    const wrong = await adapter.respondToInvitation(DEMO_IDS.kabirInvitation, "accepted");
    expect(!wrong.ok && wrong.error.code).toBe("FORBIDDEN");

    await adapter.switchDemoUser(DEMO_IDS.kabir);
    const ok = await adapter.respondToInvitation(DEMO_IDS.kabirInvitation, "accepted");
    if (!ok.ok) throw new Error(ok.error.message);
    expect(ok.value.status).toBe("accepted");
    const members = await adapter.list("teamMembers");
    expect(members.ok && members.value.some((m) => m.teamId === DEMO_IDS.physicsTeam && m.profileId === DEMO_IDS.kabir)).toBe(true);
    const team = await adapter.get("teams", DEMO_IDS.physicsTeam);
    expect(team.ok && team.value.revision).toBe(2);
    const notes = await adapter.list("notifications");
    expect(notes.ok && notes.value.some((n) => n.eventType === "invitation_accepted" && n.recipientId === DEMO_IDS.riya)).toBe(true);

    const again = await adapter.respondToInvitation(DEMO_IDS.kabirInvitation, "accepted");
    expect(again.ok).toBe(true);
    const after = await adapter.list("teamMembers");
    expect(after.ok && after.value.filter((m) => m.profileId === DEMO_IDS.kabir && m.teamId === DEMO_IDS.physicsTeam)).toHaveLength(1);
  });

  it("cannot be accepted at or after the expiry instant", async () => {
    const { adapter, advance } = make();
    await adapter.load();
    await adapter.switchDemoUser(DEMO_IDS.kabir);
    advance(12 * H);
    const res = await adapter.respondToInvitation(DEMO_IDS.kabirInvitation, "accepted");
    expect(!res.ok && res.error.code).toBe("EXPIRED");
    const inv = await adapter.get("invitations", DEMO_IDS.kabirInvitation);
    expect(inv.ok && inv.value.status).toBe("expired");
  });

  it("a declined invitation cannot be accepted later", async () => {
    const { adapter } = make();
    await adapter.load();
    await adapter.switchDemoUser(DEMO_IDS.kabir);
    expect((await adapter.respondToInvitation(DEMO_IDS.kabirInvitation, "declined")).ok).toBe(true);
    const res = await adapter.respondToInvitation(DEMO_IDS.kabirInvitation, "accepted");
    expect(!res.ok && res.error.code).toBe("CONFLICT");
  });

  it("an owner sends a purposeful invitation that expires exactly 12 hours later; duplicates and members are refused", async () => {
    const { adapter, at } = make();
    await adapter.load();
    const sent = await adapter.sendInvitation({ teamId: DEMO_IDS.impossibleTeam, recipientId: DEMO_IDS.nisha, purpose: "Help with the circuit" });
    if (!sent.ok) throw new Error(sent.error.message);
    expect(Date.parse(sent.value.expiresAt) - at()).toBe(12 * H);
    const dup = await adapter.sendInvitation({ teamId: DEMO_IDS.impossibleTeam, recipientId: DEMO_IDS.nisha, purpose: "Again" });
    expect(!dup.ok && dup.error.code).toBe("CONFLICT");
    const member = await adapter.sendInvitation({ teamId: DEMO_IDS.physicsTeam, recipientId: DEMO_IDS.aarav, purpose: "x" });
    expect(!member.ok && member.error.code).toBe("CONFLICT");
    const notes = await adapter.list("notifications");
    expect(notes.ok && notes.value.some((n) => n.recipientId === DEMO_IDS.nisha && n.eventType === "invitation_received")).toBe(true);
  });

  it("a plain member cannot invite", async () => {
    const { adapter } = make();
    await adapter.load();
    await adapter.switchDemoUser(DEMO_IDS.aarav);
    const res = await adapter.sendInvitation({ teamId: DEMO_IDS.physicsTeam, recipientId: DEMO_IDS.dev, purpose: "x" });
    expect(!res.ok && res.error.code).toBe("FORBIDDEN");
  });

  it("creates a team owned by the acting student", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.createTeam({ name: "Chemistry model", purpose: "Model of an atom", dueAt: new Date(T0 + 5 * 24 * H).toISOString() });
    if (!res.ok) throw new Error(res.error.message);
    const members = await adapter.list("teamMembers");
    expect(members.ok && members.value.some((m) => m.teamId === res.value.id && m.profileId === DEMO_IDS.riya && m.role === "owner")).toBe(true);
  });
});

describe("demo user switch", () => {
  it("switches the acting sample student and refuses unknown profiles", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.switchDemoUser(DEMO_IDS.teacher);
    expect(res.ok && res.value.currentUserId).toBe(DEMO_IDS.teacher);
    const bad = await adapter.switchDemoUser("nobody");
    expect(!bad.ok && bad.error.code).toBe("NOT_FOUND");
  });
});

describe("announcements: student submitted, teacher confirmed", () => {
  it("a student submission is unverified and notifies classmates", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.submitAnnouncement({ classroomId: DEMO_IDS.classroom, kind: "hackathon", title: "School robotics hackathon", eventAt: new Date(T0 + 6 * 24 * H).toISOString(), sourceNote: "Notice board" });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.verification).toBe("student_submitted");
    const notes = await adapter.list("notifications");
    expect(notes.ok && notes.value.filter((n) => n.entityId === res.value.id && n.eventType === "announcement_added").length).toBeGreaterThan(0);
  });

  it("only the classroom's teacher can confirm; confirming updates the linked exam", async () => {
    const { adapter } = make();
    await adapter.load();
    const denied = await adapter.reviewAnnouncement(DEMO_IDS.announcementChemPractical, { action: "confirm" });
    expect(!denied.ok && denied.error.code).toBe("FORBIDDEN");
    await adapter.switchDemoUser(DEMO_IDS.teacher);
    const ok = await adapter.reviewAnnouncement(DEMO_IDS.announcementChemPractical, { action: "confirm" });
    if (!ok.ok) throw new Error(ok.error.message);
    expect(ok.value.verification).toBe("teacher_confirmed");
    const exam = await adapter.get("exams", "exam-chem-practical");
    expect(exam.ok && exam.value.verification).toBe("confirmed");
  });

  it("a teacher's date change marks the announcement and linked records as changed", async () => {
    const { adapter } = make();
    await adapter.load();
    await adapter.switchDemoUser(DEMO_IDS.teacher);
    const newAt = new Date(T0 + 7 * 24 * H).toISOString();
    const res = await adapter.reviewAnnouncement(DEMO_IDS.announcementPhysicsTest, { action: "change", eventAt: newAt });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.status).toBe("changed");
    const exam = await adapter.get("exams", "exam-physics-unit");
    expect(exam.ok && exam.value).toMatchObject({ dueAt: newAt, status: "changed" });
    const notes = await adapter.list("notifications");
    expect(notes.ok && notes.value.some((n) => n.eventType === "announcement_changed" && n.recipientId === DEMO_IDS.riya)).toBe(true);
  });
});

describe("due events are written once", () => {
  it("delivers a due reminder and a finished timer as in-app notifications, idempotently", async () => {
    const { adapter, advance } = make();
    await adapter.load();
    await adapter.create("reminders", { id: "rem-1", ownerId: DEMO_IDS.riya, title: "Call Aarav", remindAt: new Date(T0 + 60_000).toISOString(), createdAt: new Date(T0).toISOString() });
    await adapter.create("timers", { id: "tm-1", ownerId: DEMO_IDS.riya, kind: "timer", startedAt: new Date(T0).toISOString(), targetDurationMs: 120_000, elapsedBeforePauseMs: 0, state: "running", runningSince: new Date(T0).toISOString() });
    advance(3 * 60_000);
    const first = await adapter.processDue();
    if (!first.ok) throw new Error(first.error.message);
    expect(first.value.map((n) => n.eventType).sort()).toEqual(expect.arrayContaining(["reminder_due", "timer_finished"]));
    const second = await adapter.processDue();
    expect(second.ok && second.value.filter((n) => n.eventType === "reminder_due" || n.eventType === "timer_finished")).toEqual([]);
    const timer = await adapter.get("timers", "tm-1");
    expect(timer.ok && timer.value.state).toBe("finished");
    const rem = await adapter.get("reminders", "rem-1");
    expect(rem.ok && rem.value.firedAt).toBeDefined();
  });

  it("warns once about a confirmed exam within three days, never about a tentative one", async () => {
    const { adapter, advance } = make();
    await adapter.load();
    advance(3 * 24 * H);
    const res = await adapter.processDue();
    if (!res.ok) throw new Error(res.error.message);
    const exams = res.value.filter((n) => n.eventType === "exam_upcoming");
    expect(exams.map((n) => n.entityId)).toContain("exam-physics-unit");
    expect(exams.map((n) => n.entityId)).not.toContain("exam-chem-practical");
  });
});
