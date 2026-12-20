import { describe, expect, it } from "vitest";
import { WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import { windowMinutes } from "@/core/domain/time";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";

const NOW = new Date("2026-12-19T08:53:00.000Z"); // 14:23 in Asia/Kolkata
const seed = createDemoSeed({ now: NOW });

describe("createDemoSeed", () => {
  it("produces a snapshot that passes the canonical workspace schema", () => {
    const parsed = WorkspaceSnapshotSchema.safeParse(seed);
    if (!parsed.success) console.error(parsed.error.issues);
    expect(parsed.success).toBe(true);
  });

  it("is deterministic for the same launch time", () => {
    expect(createDemoSeed({ now: NOW })).toEqual(seed);
  });

  it("is clearly labelled as synthetic demo data", () => {
    expect(seed.mode).toBe("demo");
    expect(seed.label).toBe("Demo · sample data");
  });

  it("builds calendar data relative to the launch time, so judges see upcoming dates", () => {
    const later = createDemoSeed({ now: new Date("2027-03-01T08:00:00.000Z") });
    const team = later.teams.find((t) => t.id === DEMO_IDS.physicsTeam)!;
    expect(Date.parse(team.dueAt)).toBeGreaterThan(Date.parse("2027-03-01T08:00:00.000Z"));
    for (const w of later.availability) expect(Date.parse(w.start)).toBeGreaterThan(Date.parse("2027-03-01T08:00:00.000Z"));
  });

  it("seeds the four specified pupils with their stated project availability", () => {
    const minutesFor = (memberId: string) =>
      seed.availability.filter((w) => w.memberId === memberId).reduce((sum, w) => sum + windowMinutes(w), 0);
    expect(minutesFor(DEMO_IDS.riya)).toBe(90);
    expect(minutesFor(DEMO_IDS.aarav)).toBe(120);
    expect(minutesFor(DEMO_IDS.nisha)).toBe(60);
    expect(minutesFor(DEMO_IDS.kabir)).toBe(120);
  });

  it("invites Kabir as pending with an expiry exactly 12 hours after creation", () => {
    const inv = seed.invitations.find((i) => i.recipientId === DEMO_IDS.kabir)!;
    expect(inv.status).toBe("pending");
    expect(inv.purpose).toBe("Presentation and coordination");
    expect(Date.parse(inv.expiresAt) - Date.parse(inv.createdAt)).toBe(12 * 60 * 60 * 1000);
    expect(seed.teamMembers.some((m) => m.profileId === DEMO_IDS.kabir && m.teamId === inv.teamId)).toBe(false);
  });

  it("contains the intentional manual overload: Riya holds two 90-minute tasks with 90 minutes available", () => {
    const riyaAssignments = seed.assignments.filter((a) => a.memberId === DEMO_IDS.riya);
    const assigned = riyaAssignments
      .map((a) => seed.tasks.find((t) => t.id === a.taskId)!)
      .reduce((sum, t) => sum + t.durationMinutes, 0);
    expect(riyaAssignments).toHaveLength(2);
    expect(assigned).toBe(180);
    expect(riyaAssignments.every((a) => a.locked === false)).toBe(true);
  });

  it("gives the final review a dependency on the slides and the prototype", () => {
    const review = seed.tasks.find((t) => t.id === DEMO_IDS.taskReview)!;
    expect([...review.dependencyIds].sort()).toEqual([DEMO_IDS.taskPrototype, DEMO_IDS.taskSlides].sort());
    expect(review.durationMinutes).toBe(30);
  });

  it("includes a guaranteed impossible team: the only qualified member has no available time", () => {
    const team = seed.teams.find((t) => t.id === DEMO_IDS.impossibleTeam)!;
    const tasks = seed.tasks.filter((t) => t.projectId === team.projectId);
    const memberIds = seed.teamMembers.filter((m) => m.teamId === team.id).map((m) => m.profileId);
    for (const task of tasks) {
      const qualified = memberIds.filter((id) => {
        const profile = seed.profiles.find((p) => p.id === id)!;
        return task.requiredSkills.every((r) => profile.skills.some((s) => s.id === r.skillId && s.level >= r.minimum));
      });
      expect(qualified.length).toBeGreaterThan(0);
      for (const id of qualified) expect(seed.availability.filter((w) => w.memberId === id)).toHaveLength(0);
    }
  });

  it("keeps the tentative Chemistry practical from blocking anyone's time", () => {
    const tentative = seed.announcements.find((a) => a.verification === "student_submitted")!;
    expect(tentative).toBeDefined();
    expect(seed.commitments.some((c) => c.sourceAnnouncementId === tentative.id && c.blocking)).toBe(false);
  });
});
