import { describe, expect, it } from "vitest";
import { agenda, chapterProgress, myTeams, nextDeadline, teamOverview, todayItems } from "@/core/domain/selectors";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";

const NOW = Date.parse("2026-12-19T08:53:00.000Z"); // 14:23 IST, launch day
const seed = createDemoSeed({ now: new Date(NOW) });
const DAY = 24 * 60 * 60 * 1000;

describe("todayItems", () => {
  it("lists the current student's open items due or happening today, in time order", () => {
    const items = todayItems(seed, NOW);
    expect(items.map((i) => i.id)).toEqual(["ptask-plane-summary"]);
  });

  it("includes the student's own commitments and project work on the planning day", () => {
    const items = todayItems(seed, NOW + DAY);
    const ids = items.map((i) => i.id);
    expect(ids).toEqual(["cmt-riya-school", "cmt-riya-study", DEMO_IDS.taskPrototype, DEMO_IDS.taskData]);
    const times = items.map((i) => Date.parse(i.at));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it("never includes another student's private commitments", () => {
    const items = todayItems(seed, NOW + DAY);
    expect(items.some((i) => i.id === "cmt-aarav-tuition" || i.id === "cmt-nisha-exam")).toBe(false);
  });
});

describe("nextDeadline", () => {
  it("returns the earliest open dated item for the current student", () => {
    const next = nextDeadline(seed, NOW);
    expect(next?.id).toBe("ptask-plane-summary");
  });

  it("skips completed work and items already past", () => {
    const later = nextDeadline(seed, NOW + 2 * DAY + 12 * 60 * 60 * 1000); // after the D2 21:00 tasks
    expect(later?.id).toBe(DEMO_IDS.taskSlides);
  });

  it("returns null when nothing is left", () => {
    expect(nextDeadline(seed, NOW + 365 * DAY)).toBeNull();
  });
});

describe("agenda", () => {
  const days = agenda(seed, NOW, 7);
  const all = days.flatMap((d) => d.items);

  it("groups items by local day in order", () => {
    const keys = days.map((d) => d.dateKey);
    expect([...keys].sort()).toEqual(keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("shows a teacher-confirmed exam once, not again as an announcement or a commitment", () => {
    expect(all.filter((i) => i.title.startsWith("Physics unit test"))).toHaveLength(1);
  });

  it("keeps the tentative practical visibly tentative", () => {
    const practical = all.find((i) => i.id === "exam-chem-practical");
    expect(practical?.tentative).toBe(true);
  });

  it("marks an unverified opportunity as unverified, not as a tentative date", () => {
    const wide = agenda(seed, NOW, 14).flatMap((d) => d.items);
    const opp = wide.find((i) => i.kind === "opportunity");
    expect(opp).toMatchObject({ tentative: false, unverified: true });
  });

  it("shows only the current student's private commitments", () => {
    expect(all.some((i) => i.id === "cmt-aarav-tuition")).toBe(false);
    expect(all.some((i) => i.id === "cmt-riya-study")).toBe(true);
  });

  it("filters by category", () => {
    const projectOnly = agenda(seed, NOW, 7, ["project"]).flatMap((d) => d.items);
    expect(projectOnly.length).toBeGreaterThan(0);
    expect(projectOnly.every((i) => i.category === "project")).toBe(true);
  });
});

describe("myTeams and teamOverview", () => {
  it("lists teams the current student has accepted", () => {
    expect(myTeams(seed).map((t) => t.id).sort()).toEqual([DEMO_IDS.impossibleTeam, DEMO_IDS.physicsTeam].sort());
  });

  it("summarises members, invitations and current owners from stored records", () => {
    const o = teamOverview(seed, DEMO_IDS.physicsTeam, NOW)!;
    expect(o.members.map((m) => m.profile.id).sort()).toEqual([DEMO_IDS.aarav, DEMO_IDS.nisha, DEMO_IDS.riya].sort());
    expect(o.invitations).toEqual([expect.objectContaining({ id: DEMO_IDS.kabirInvitation, effectiveStatus: "pending" })]);
    expect(o.tasks).toHaveLength(5);
    expect(o.tasks.filter((t) => t.assignment === null).map((t) => t.task.id).sort()).toEqual([DEMO_IDS.taskReview, DEMO_IDS.taskSlides].sort());
  });

  it("shows the invitation as expired after 12 hours", () => {
    const o = teamOverview(seed, DEMO_IDS.physicsTeam, NOW + 12 * 60 * 60 * 1000)!;
    expect(o.invitations[0]!.effectiveStatus).toBe("expired");
  });

  it("returns null for an unknown team", () => {
    expect(teamOverview(seed, "nope", NOW)).toBeNull();
  });
});

describe("chapterProgress", () => {
  it("counts completed chapters per subject", () => {
    expect(chapterProgress(seed, "subj-physics")).toEqual({ done: 2, total: 4, remaining: ["Motion in a plane", "Laws of motion"] });
  });
});
