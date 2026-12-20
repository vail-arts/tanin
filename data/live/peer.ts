import { z } from "zod";
import { SkillSchema, TimeWindowSchema, TimeZoneSchema, WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import { createLocalWorkspace } from "../local/seed";
import { save, type Division } from "./workspace";

const participant = z.object({
  displayName: z.string().trim().min(1).max(80),
  timeZone: TimeZoneSchema,
  skills: z.array(SkillSchema).max(40),
  windows: z.array(TimeWindowSchema).max(740),
}).strict();

// Peer invites never create a school seat or confer a teacher role.
export function addPeer(doc: Division | null, user: string, input: unknown, dueAt: string, now: Date) {
  const p = participant.parse(input);
  const seed = createLocalWorkspace({
    displayName: p.displayName, timeZone: p.timeZone, skills: p.skills, subjects: [],
    chapters: [], interests: [], exams: [], commitments: [], freeTime: [],
  }, now);
  const ws = doc?.workspace ?? seed;
  const team = ws.teams[0];
  return save(doc, WorkspaceSnapshotSchema.parse({
    ...ws, mode: "live", label: "Shared team", currentUserId: user, timeZone: p.timeZone,
    bopsSettings: seed.bopsSettings, widgets: seed.widgets,
    profiles: [...(doc?.workspace.profiles ?? []), { ...seed.profiles[0], id: user, skills: p.skills }],
    privateProfiles: [...(doc?.workspace.privateProfiles ?? []), { ...seed.privateProfiles[0], profileId: user }],
    availability: [...ws.availability, ...p.windows.filter(w => Date.parse(w.end) <= Date.parse(dueAt))
      .map((w, i) => ({ ...w, id: user+"."+i, memberId: user }))],
    teamMembers: team ? [...ws.teamMembers, {
      id: user, teamId: team.id, profileId: user, role: "member", joinedAt: now.toISOString(),
    }] : [],
    teams: team ? [{ ...team, revision: team.revision + 1 }] : [],
  }));
}
