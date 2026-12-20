import { describe, it, expect } from "vitest";
import { acting, join, visible, type Seat } from "@/data/live/workspace";
import { execute } from "@/data/live/commands";
import { handleCommand } from "@/core/commands";
import { unreadDirectCount } from "@/core/domain/collab";

const now = new Date("2026-12-21T06:00:00Z");
const dueAt = "2026-12-23T10:00:00Z";
const alice: Seat = {
  user: "00000000-0000-4000-8000-000000000001",
  school: "school",
  division: "class",
  grade: 11,
  stream: "Science",
  section: "A",
  role: "student",
};
const bob = { ...alice, user: "00000000-0000-4000-8000-000000000002" };
const teacher: Seat = { ...alice, user: "00000000-0000-4000-8000-000000000003", role: "teacher" };
function fixture() {
  const answers = {
    timeZone: "UTC",
    subjects: ["Physics"],
    chapters: [],
    skills: [{ name: "Design", level: 4 as const }],
    interests: [],
    exams: [],
    freeTime: [{ weekdays: [1, 2], start: "08:00", end: "14:00" }],
    commitments: [{ weekdays: [1], start: "09:00", end: "10:00", kind: "school" as const, label: "Private label" }],
  };
  let doc = join(null, alice, { ...answers, displayName: "Alice", goals: "Secret goal" }, now);
  doc = join(doc, bob, { ...answers, displayName: "Bob" }, now);
  doc = join(doc, teacher, { ...answers, displayName: "Teacher" }, now);
  return {
    view: (seat: Seat) => visible(acting(doc, seat), now),
    async run(seat: Seat, op: string, args: unknown[], date = now) {
      const outcome = await execute(doc, seat, op, args, date);
      if (outcome.next) doc = outcome.next;
      return outcome.result;
    },
  };
}

describe("live classroom server transactions", () => {
  it("syncs confirmed exam dates to student planners and BOPS without duplicates", async () => {
    const { run, view } = fixture();
    const post = { classroomId: "class", kind: "exam", title: "Physics final", eventAt: dueAt };
    expect(await run(alice, "submitAnnouncement", [post])).toMatchObject({ ok: true });
    const id = view(alice).announcements[0]!.id;
    expect(view(bob).exams).toHaveLength(0);
    expect(await run(teacher, "reviewAnnouncement", [id, { action: "confirm" }])).toMatchObject({ ok: true });
    const ws = view(bob);
    expect(ws.exams).toMatchObject([{ ownerId: bob.user, dueAt, verification: "confirmed" }]);
    expect(
      handleCommand("When is Physics exam?", {
        actingUserId: bob.user,
        mode: "live",
        workspace: ws,
        now: now.toISOString(),
      }).message,
    ).toContain("Physics final");
    expect(await run(bob, "update", ["exams", ws.exams[0]!.id, { title: "Fake" }])).toMatchObject({ ok: false });
    const changed = "2026-12-24T10:00:00Z";
    await run(teacher, "reviewAnnouncement", [id, { action: "change", eventAt: changed }]);
    expect(view(alice).exams).toMatchObject([{ status: "changed", dueAt: changed }]);
    await run(teacher, "reviewAnnouncement", [id, { action: "cancel" }]);
    expect(view(alice).exams).toMatchObject([{ status: "cancelled" }]);
  });
  it("checks membership, expiry, team planning, revisions and BOPS", async () => {
    const { view, run } = fixture();
    expect(await run(alice, "createTeam", [{ name: "Physics", dueAt }])).toMatchObject({ ok: true });
    const team = view(alice).teams[0]!;
    const invite = [{ teamId: team.id, recipientId: bob.user, purpose: "Design" }];
    expect(await run(alice, "sendInvitation", invite)).toMatchObject({ ok: true });
    expect(await run(alice, "sendInvitation", invite)).toMatchObject({ ok: false });
    const response = [view(bob).invitations[0]!.id, "accepted"];
    expect(await run(teacher, "respondToInvitation", response)).toMatchObject({ ok: false });
    expect(await run(bob, "respondToInvitation", response, new Date(+now + 43200000))).toMatchObject({
      error: { code: "EXPIRED" },
    });
    expect(await run(bob, "respondToInvitation", response)).toMatchObject({ ok: true });
    expect(
      await run(alice, "create", [
        "tasks",
        {
          id: "task",
          projectId: team.projectId,
          title: "Sketch",
          durationMinutes: 30,
          dueAt,
          priority: 1,
          requiredSkills: [],
          dependencyIds: [],
          status: "todo",
        },
      ]),
    ).toMatchObject({ ok: true });
    const revision = view(alice).teams[0]!.revision;
    const apply = [team.id, revision, { acknowledgeUnassigned: false }];
    expect(await run(bob, "applyPlan", apply)).toMatchObject({ ok: false });
    expect(await run(alice, "applyPlan", apply)).toMatchObject({ ok: true });
    expect(await run(alice, "applyPlan", apply)).toMatchObject({ error: { code: "STALE_REVISION" } });
    expect(view(bob).assignments).toHaveLength(1);
    const note = {
      id: "shared-note", teamId: team.id, title: "Poster", body: "First draft",
      createdById: alice.user, updatedById: alice.user,
      createdAt: now.toISOString(), updatedAt: "2099-01-01T00:00:00.000Z",
    };
    expect(await run(alice, "create", ["teamNotes", note])).toMatchObject({ ok: true });
    expect(view(bob).teamNotes[0]?.updatedAt).toBe(now.toISOString());
    expect(await run(bob, "update", ["teamNotes", note.id, { body: "Second draft", updatedById: bob.user }])).toMatchObject({ ok: true });
    expect(view(alice).teamNotes[0]?.body).toBe("Second draft");
    expect(Date.parse(view(alice).teamNotes[0]!.updatedAt)).toBeGreaterThan(+now);
    expect(view(teacher).teamNotes).toHaveLength(0);
    expect(view(bob).notifications.some((n) => n.eventType === "plan_applied" && n.entityId === team.id)).toBe(true);
    expect(view(teacher).notifications.some((n) => n.eventType === "plan_applied")).toBe(false);
    expect(view(teacher).tasks).toHaveLength(0);
    const ws = view(bob);
    expect(ws.routines.every((r) => r.ownerId === bob.user)).toBe(true);
    expect(JSON.stringify(ws)).not.toContain("Secret goal");
    const ctx = { actingUserId: bob.user, mode: "live" as const, workspace: ws, now: now.toISOString() };
    expect(handleCommand("Check my team's workload", ctx).message).toContain("Physics");
    expect(handleCommand("Show my team tasks", ctx).message).toContain("Sketch");
    expect(handleCommand("Show my notifications", ctx).message).toContain("Alice");
  });
  it("keeps settings and messages private and restricts classroom confirmation", async () => {
    const { view, run } = fixture();
    const thread = { id: "dm", memberIds: [alice.user, bob.user], readAt: {}, createdAt: now.toISOString() };
    expect(await run(alice, "create", ["directThreads", thread])).toMatchObject({ ok: true });
    const msg = {
      id: "message",
      scope: "direct",
      scopeId: "dm",
      authorId: alice.user,
      body: "Hi Bob",
      createdAt: now.toISOString(),
    };
    expect(await run(teacher, "create", ["messages", msg])).toMatchObject({ ok: false });
    expect(await run(alice, "create", ["messages", msg])).toMatchObject({ ok: true });
    expect(unreadDirectCount(view(bob))).toBe(1);
    expect(view(teacher).messages).toHaveLength(0);
    expect(await run(bob, "update", ["directThreads", "dm", { readAt: { [alice.user]: now.toISOString() } }])).toMatchObject({ ok: false });
    expect(
      await run(bob, "update", ["directThreads", "dm", { readAt: { [bob.user]: "2099-01-01T00:00:00.000Z" } }]),
    ).toMatchObject({ ok: true });
    expect(view(bob).directThreads[0]?.readAt[bob.user]).toBe(now.toISOString());
    expect(unreadDirectCount(view(bob))).toBe(0);
    expect(
      await run(alice, "updateSettings", [{ bopsSettings: { ...view(alice).bopsSettings, accessory: "glasses" } }]),
    ).toMatchObject({ ok: true });
    expect(view(bob).bopsSettings.accessory).toBe("none");
    expect(view(alice).bopsSettings.accessory).toBe("glasses");
    expect(
      await run(bob, "submitAnnouncement", [{ classroomId: "class", kind: "general", title: "Meeting" }]),
    ).toMatchObject({ ok: true });
    const review = [view(alice).announcements[0]!.id, { action: "confirm" }];
    expect(await run(alice, "reviewAnnouncement", review)).toMatchObject({ ok: false });
    expect(await run(teacher, "reviewAnnouncement", review)).toMatchObject({ ok: true });
    expect(view(bob).announcements[0]?.verification).toBe("teacher_confirmed");
    expect(await run(bob, "switchDemoUser", [teacher.user])).toMatchObject({ ok: false });
    expect(() => view({ ...bob, role: "teacher" })).toThrow();
  });
});
