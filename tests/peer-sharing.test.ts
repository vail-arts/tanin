import { describe, expect, it } from "vitest";
import { createLocalWorkspace } from "@/data/local/seed";
import { createTeam } from "@/data/demo/services";
import { addPeer } from "@/data/live/peer";
import { sharedProfile } from "@/data/live/sharing";
import { acting, save, visible } from "@/data/live/workspace";

const now = new Date("2026-11-02T08:00:00Z");
const dueAt = "2026-11-02T13:00:00Z";
const local = createLocalWorkspace({
  displayName: "Anna", timeZone: "UTC", skills: [{name:"Design",level:3}], interests: ["Private hobby"],
  subjects: ["Private course"], chapters: [], exams: [], goals: "Private goal",
  freeTime: [{ weekdays: [1], start: "09:00", end: "14:00" }],
  commitments: [{ weekdays: [1], start: "10:00", end: "11:00", kind: "personal", label: "Private visit" }],
}, now);

describe("account-free team sharing", () => {
  it("projects only available slots until the deadline before sending", () => {
    const p = sharedProfile(local, dueAt, now);
    expect(JSON.stringify(p)).not.toContain("Private");
    expect(p.windows).toEqual([
      {start:"2026-11-02T09:00:00.000Z",end:"2026-11-02T10:00:00.000Z"},
      {start:"2026-11-02T11:00:00.000Z",end:"2026-11-02T13:00:00.000Z"},
    ]);
    expect(() => sharedProfile({...local, mode:"demo"}, dueAt, now)).toThrow();
    expect(() => addPeer(null, "peer", {...p, role:"teacher"}, dueAt, now)).toThrow();
  });

  it("checks actual team membership and keeps school, settings and private data separate", () => {
    const p = sharedProfile(local, dueAt, now);
    const first = addPeer(null, "anna", p, dueAt, now);
    const team = createTeam(first.workspace, {name:"Design",dueAt}, now.getTime());
    if (!team.ok) throw Error(team.error.message);
    const together = addPeer(save(first, team.next), "ben", {...p,displayName:"Ben"}, dueAt, now);
    const id = team.value.id;
    expect(() => acting(together, {user:"outsider", team:id})).toThrow();
    expect(() => acting(together, {user:"anna", team:"other"})).toThrow();
    const view = visible(acting(together, {user:"ben", team:id}), now);
    expect(view.profiles).toHaveLength(2);
    expect(view.teamMembers.map(m => m.role)).toEqual(["owner","member"]);
    expect(view.privateProfiles.map(p => p.profileId)).toEqual(["ben"]);
    expect(view.classroomMembers).toEqual([]);
    expect(view.availability.filter(w => w.memberId === "anna")).toHaveLength(2);
    expect(view.teams[0]!.revision).toBe(2);
  });
});
