import { describe, expect, it } from "vitest";
import { WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import { routeFor } from "@/core/routes";
import { availabilityFor, commitmentsFor } from "@/core/domain/routines";
import { createLocalWorkspace, type OnboardingAnswers } from "@/data/local/seed";

const NOW = new Date("2026-12-19T08:53:00.000Z"); // Saturday 14:23 IST
const answers: OnboardingAnswers = {
  displayName: "Asha",
  classLevel: 12,
  stream: "Science",
  timeZone: "Asia/Kolkata",
  subjects: ["Physics", "Mathematics", "Physics"],
  chapters: [{ subject: "Physics", title: "Electrostatics", done: true }, { subject: "Physics", title: "Current electricity", done: false }],
  skills: [{ name: "Python", level: 3 }, { name: "python", level: 4 }, { name: "Design", level: 2 }],
  interests: ["Robotics"],
  freeTime: [{ weekdays: [1, 2, 3, 4, 5], start: "18:00", end: "20:00" }],
  commitments: [{ weekdays: [1, 3], start: "18:30", end: "19:30", kind: "tuition", label: "Maths tuition" }],
  exams: [{ subject: "Physics", title: "Physics pre-board", date: "2027-01-10" }],
};

describe("local workspace from onboarding", () => {
  const ws = createLocalWorkspace(answers, NOW);

  it("is a valid workspace snapshot in local mode", () => {
    const parsed = WorkspaceSnapshotSchema.safeParse(ws);
    expect(parsed.success ? null : parsed.error.issues).toBeNull();
    expect(ws.mode).toBe("local");
  });

  it("dedupes subjects and skills and keeps private fields separate", () => {
    expect(ws.subjects.map((s) => s.name)).toEqual(["Physics", "Mathematics"]);
    expect(ws.profiles[0]!.skills.map((s) => s.id)).toEqual(["python", "design"]);
    expect(JSON.stringify(ws.profiles)).not.toMatch(/ageBand|goals/);
  });

  it("keeps weekly free time and blocks as routines that repeat without end", () => {
    // Weekdays only within 14 days from a Saturday: 10 windows; Mon and Wed tuition: 4 blocks.
    const DAY = 24 * 3_600_000;
    expect(availabilityFor(ws, ws.currentUserId, NOW.getTime(), NOW.getTime() + 14 * DAY)).toHaveLength(10);
    const busy = commitmentsFor(ws, ws.currentUserId, NOW.getTime(), NOW.getTime() + 14 * DAY);
    expect(busy.every((c) => c.blocking && c.label === "Maths tuition")).toBe(true);
    expect(busy).toHaveLength(4);
    // Regression: the old model copied 14 days and then ran out.
    expect(availabilityFor(ws, ws.currentUserId, NOW.getTime() + 30 * DAY, NOW.getTime() + 44 * DAY)).toHaveLength(10);
  });

  it("stores typed exam dates as the student's own, unconfirmed record", () => {
    expect(ws.exams[0]).toMatchObject({ verification: "tentative", dueAt: "2027-01-10T03:30:00.000Z" });
  });

  it("routes the local workspace under /app", () => {
    expect(routeFor("local", "planner")).toBe("/app/planner");
  });
});
