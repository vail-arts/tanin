import type { WorkspaceSnapshot } from "@/core/domain/types";
import { toPlanRequest } from "@/core/domain/planning";
import { clip, mergeIntervals, subtractIntervals } from "@/core/workload/intervals";

export const ACTIVE_SHARE = "tanin:shared:active";
const SAVED = "tanin:shared:teams";
export type Access = { space: string; key: string; name: string };
export type TeamInfo = { name: string; dueAt: string; purpose?: string };

export function savedShares(): Access[] {
  try {
    const values = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
    return Array.isArray(values) ? values.filter(a => a && typeof a.space === "string" && typeof a.key === "string" && typeof a.name === "string") : [];
  } catch { return []; }
}

export function activeShare() {
  return savedShares().find(a => a.space === localStorage.getItem(ACTIVE_SHARE));
}

export function clearShares() {
  localStorage.removeItem(SAVED);
  localStorage.removeItem(ACTIVE_SHARE);
}

export function switchSpace(access?: Access) {
  if (access) {
    const others = savedShares().filter(a => a.space !== access.space);
    localStorage.setItem(SAVED, JSON.stringify([...others, access]));
    localStorage.setItem(ACTIVE_SHARE, access.space);
  } else localStorage.removeItem(ACTIVE_SHARE);
  window.location.assign("/app/teams");
}

// Expand private routines locally. Only the resulting usable project windows leave this browser.
export function sharedProfile(ws: WorkspaceSnapshot, dueAt: string, now = new Date()) {
  const me = ws.profiles.find(p => p.id === ws.currentUserId);
  if (ws.mode !== "local" || !me || Date.parse(dueAt) - now.getTime() > 366 * 86400000)
    throw Error("Choose a deadline within one year.");
  const id = crypto.randomUUID();
  const start = now.toISOString();
  const plan = toPlanRequest({
    ...ws,
    teams: [...ws.teams, { id, name: "Availability", projectId: id, dueAt, scope: "private", revision: 1 }],
    teamMembers: [...ws.teamMembers, { id, teamId: id, profileId: me.id, role: "owner", joinedAt: start }],
  }, id, start);
  if (!plan.ok) throw Error("Check your availability and project deadline.");
  const member = plan.value.members[0]!;
  const interval = (w: { start: string; end: string }) => ({ s: Date.parse(w.start), e: Date.parse(w.end) });
  const slots = clip(subtractIntervals(mergeIntervals(member.availableWindows.map(interval)),
    mergeIntervals(member.blockedWindows.map(interval))), interval(plan.value.horizon));
  return {
    displayName: me.displayName, timeZone: me.timezone, skills: me.skills,
    windows: slots.map(({s,e}) => ({ start: new Date(s).toISOString(), end: new Date(e).toISOString() })),
  };
}
