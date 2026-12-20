import { describe, expect, it } from "vitest";
import { availabilityFor, commitmentsFor, expandRoutine } from "@/core/domain/routines";
import { toPlanRequest } from "@/core/domain/planning";
import { WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import type { Routine, WorkspaceSnapshot } from "@/core/domain/types";
import { createLocalWorkspace, type OnboardingAnswers } from "@/data/local/seed";

const TZ = "Asia/Kolkata";
const NOW = new Date("2026-12-19T08:53:00.000Z"); // Saturday 14:23 IST
const DAY = 24 * 3600_000;

const tuition: Routine = { id: "rt-tuition", ownerId: "me", type: "busy", kind: "tuition", label: "Maths tuition", weekdays: [1, 3], start: "18:30", end: "19:30" };
const evenings: Routine = { id: "rt-free", ownerId: "me", type: "free", weekdays: [1, 2, 3, 4, 5], start: "17:00", end: "20:00" };

describe("weekly routines", () => {
  it("expands on the right local weekdays and times", () => {
    const out = expandRoutine(tuition, NOW.getTime(), NOW.getTime() + 7 * DAY, TZ);
    expect(out).toHaveLength(2);
    // Monday 21 Dec, 18:30 IST = 13:00 UTC
    expect(out[0]!.start).toBe("2026-12-21T13:00:00.000Z");
    expect(out[0]!.end).toBe("2026-12-21T14:00:00.000Z");
  });

  it("keeps repeating far beyond the first two weeks (no fixed expansion horizon)", () => {
    const from = NOW.getTime() + 60 * DAY;
    const out = expandRoutine(evenings, from, from + 7 * DAY, TZ);
    expect(out).toHaveLength(5);
  });

  it("respects from and until dates", () => {
    const limited: Routine = { ...evenings, from: "2026-12-22", until: "2026-12-23" };
    const out = expandRoutine(limited, NOW.getTime(), NOW.getTime() + 14 * DAY, TZ);
    expect(out.map((w) => w.date)).toEqual(["2026-12-22", "2026-12-23"]);
  });

  it("uses the time zone's own clock across a daylight-saving change", () => {
    const r: Routine = { id: "rt-ny", ownerId: "me", type: "free", weekdays: [0, 1, 2, 3, 4, 5, 6], start: "09:00", end: "10:00" };
    const from = Date.parse("2027-03-13T00:00:00Z");
    const out = expandRoutine(r, from, from + 3 * DAY, "America/New_York");
    // 09:00 EST is 14:00 UTC; after the 14 March change, 09:00 EDT is 13:00 UTC.
    expect(out.map((w) => w.start.slice(11, 16))).toEqual(["14:00", "13:00", "13:00"]);
  });

  it("merges one-off and routine time for a member and keeps busy labels private to the owner", () => {
    const base = createLocalWorkspace(answers, NOW);
    const free = availabilityFor(base, base.currentUserId, NOW.getTime(), NOW.getTime() + 7 * DAY);
    expect(free.length).toBe(5);
    const busy = commitmentsFor(base, base.currentUserId, NOW.getTime(), NOW.getTime() + 7 * DAY);
    expect(busy.every((c) => c.blocking)).toBe(true);
    expect(busy.length).toBe(2);
  });
});

const answers: OnboardingAnswers = {
  displayName: "Asha",
  classLevel: 12,
  stream: "Science",
  timeZone: TZ,
  subjects: ["Physics"],
  chapters: [],
  skills: [{ name: "Python", level: 3 }],
  interests: [],
  freeTime: [{ weekdays: [1, 2, 3, 4, 5], start: "17:00", end: "20:00" }],
  commitments: [{ weekdays: [1, 3], start: "18:30", end: "19:30", kind: "tuition", label: "Maths tuition" }],
  exams: [],
};

describe("onboarding stores weekly time as routines", () => {
  it("saves routines instead of a fixed number of copied days, and the snapshot stays valid", () => {
    const ws = createLocalWorkspace(answers, NOW);
    expect(WorkspaceSnapshotSchema.safeParse(ws).success).toBe(true);
    expect(ws.routines.map((r) => r.type).sort()).toEqual(["busy", "free"]);
    expect(ws.availability).toHaveLength(0);
  });

  it("feeds routine time into planning for any horizon", () => {
    const ws = createLocalWorkspace(answers, NOW);
    const teamId = "team-x";
    const withTeam: WorkspaceSnapshot = {
      ...ws,
      teams: [{ id: teamId, name: "Science fair", projectId: "project-x", dueAt: new Date(NOW.getTime() + 40 * DAY).toISOString(), revision: 1, scope: "private" }],
      teamMembers: [{ id: "tm-x", teamId, profileId: ws.currentUserId, role: "owner", joinedAt: NOW.toISOString() }],
    };
    const r = toPlanRequest(withTeam, teamId, NOW.toISOString());
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const me = r.value.members[0]!;
    // About 40 days of weekday evenings, not just the first two weeks.
    expect(me.availableWindows.length).toBeGreaterThan(25);
    expect(me.blockedWindows.length).toBeGreaterThan(10);
  });
});
