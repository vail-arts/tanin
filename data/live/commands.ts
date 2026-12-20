import { z } from "zod";
import { IdSchema, IsoTimeSchema } from "@/core/domain/schemas";
import { REMOVABLE_COLLECTIONS, type WorkspaceAdapter } from "../adapter";
import { createDemoAdapter, RECORD_SCHEMAS } from "../demo/adapter";
import { addNotifications } from "../demo/services";
import { acting, save, visible, type Division, type Member } from "./workspace";

const methods = [
  "create",
  "update",
  "remove",
  "updateSettings",
  "respondToInvitation",
  "previewPlan",
  "applyPlan",
  "setAssignment",
  "sendInvitation",
  "cancelInvitation",
  "createTeam",
  "submitAnnouncement",
  "reviewAnnouncement",
  "processDue",
] as const satisfies readonly (keyof WorkspaceAdapter)[];
const denied = { ok: false, error: { code: "FORBIDDEN", message: "This change is not permitted." } } as const;
const record = z.record(z.string(), z.unknown());

export async function execute(doc: Division, seat: Member, operation: string, args: unknown[], now: Date) {
  const ws = acting(doc, seat);
  const allowed = z.enum(methods).safeParse(operation);
  if (!allowed.success) return { result: denied };
  const method = allowed.data;
  if (method === "create" || method === "update" || method === "remove") {
    const collection = args[0];
    if (typeof collection !== "string" || !Object.hasOwn(RECORD_SCHEMAS, collection)) return { result: denied };
    if (
      collection === "exams" &&
      method !== "create" &&
      ws.exams.some((e) => e.id === args[1] && e.sourceAnnouncementId)
    )
      return { result: denied };
    if (method === "remove" && !REMOVABLE_COLLECTIONS.some((c) => c === collection)) return { result: denied };
    if (method !== "create") {
      const id = IdSchema.parse(args[1]);
      const rows = visible(ws, now)[collection as keyof typeof RECORD_SCHEMAS];
      if (!rows.some((r) => r.id === id)) return { result: denied };
    }
    if (method !== "remove") {
      const index = method === "create" ? 1 : 2;
      const value = record.parse(args[index]);
      if (
        collection === "profiles" &&
        ["schoolId", "section", "classLevel", "stream"].some(
          (k) =>
            k in value &&
            value[k] !==
              Reflect.get(
                ws.profiles.find((p) => p.id === seat.user)!,
                k,
              ),
        )
      )
        return { result: denied };
      if (collection === "messages" && method === "create") value.createdAt = now.toISOString();
      if (collection === "teamNotes") {
        const previous = method === "update" ? ws.teamNotes.find(n => n.id === args[1]) : undefined;
        if (method === "create") value.createdAt = now.toISOString();
        value.updatedAt = new Date(Math.max(now.getTime(), previous ? Date.parse(previous.updatedAt) + 1 : 0)).toISOString();
      }
      if (collection === "directThreads" && method === "update" && value.readAt) {
        const thread = ws.directThreads.find(t => t.id === args[1]);
        if (!thread?.memberIds.includes(seat.user)) return {result: denied};
        const read = record.parse(value.readAt);
        if (Object.keys(read).some(id => id !== seat.user && read[id] !== thread.readAt[id])) return {result: denied};
        value.readAt = { ...thread.readAt, [seat.user]: now.toISOString() };
      }
      if (collection === "exams" && (value.sourceAnnouncementId || String(value.id).startsWith("class-exam.")))
        return { result: denied };
      if (collection === "commitments" && value.sourceAnnouncementId) return { result: denied };
      if (collection === "exams" && value.verification && value.verification !== "tentative") return { result: denied };
      if (collection === "availability" && String(value.id).startsWith("shared.")) return { result: denied };
      args[index] = value;
    }
  }
  if (method === "createTeam" || (method === "update" && args[0] === "teams")) {
    const due = record.parse(args[method === "createTeam" ? 0 : 2]).dueAt;
    if (due !== undefined && Date.parse(IsoTimeSchema.parse(due)) - now.getTime() > 366 * 86400000) {
      return {
        result: { ok: false, error: { code: "VALIDATION", message: "Choose a project deadline within one year." } },
      };
    }
  }
  if (method === "reviewAnnouncement") z.object({ action: z.enum(["confirm", "change", "cancel"]) }).parse(args[1]);
  if (method === "applyPlan") z.object({ acknowledgeUnassigned: z.boolean() }).parse(args[2]);
  // Reuse the existing validated domain transactions, with a fresh request-local memory store.
  // The seed is exclusively the authenticated database record. Never load synthetic data.
  const engine = createDemoAdapter({ seed: () => ws, now: () => now });
  await engine.load();
  let changed = false;
  engine.subscribe(() => {
    changed = true;
  });
  const response = (await Reflect.apply(engine[method], engine, args)) as
    { ok: true; value: unknown } | { ok: false; error: { code: string; message: string } };
  if (!response.ok)
    return { result: { ok: false, error: { code: response.error.code, message: response.error.message } } };
  const loaded = await engine.load();
  if (!loaded.ok) throw Error("Transaction failed");
  let next = loaded.value.snapshot;
  if (changed && (method === "applyPlan" || method === "setAssignment")) {
    const task = method === "setAssignment" ? next.tasks.find((t) => t.id === args[0]) : undefined;
    const team = next.teams.find((t) => (task ? t.projectId === task.projectId : t.id === args[0]));
    if (team) {
      const recipients = next.teamMembers.filter((m) => m.teamId === team.id && m.profileId !== seat.user);
      next = addNotifications(
        next,
        recipients.map((m) => ({
          id: "plan-" + crypto.randomUUID(),
          recipientId: m.profileId,
          eventType: "plan_applied",
          entityId: team.id,
          eventKey: "plan_applied:" + team.id + ":r" + team.revision,
          message: team.name + (task ? " has an updated assignment." : " has a new workload plan."),
          createdAt: now.toISOString(),
        })),
      ).ws;
    }
  }
  let value = response.value;
  if (method === "applyPlan" || method === "updateSettings") value = visible(next, now);
  if (method === "setAssignment")
    value = { snapshot: visible(next, now), violations: (value as { violations: unknown }).violations };
  if (method === "processDue") value = (value as { recipientId: string }[]).filter((n) => n.recipientId === seat.user);
  return { result: { ok: true, value }, next: changed ? save(doc, next) : undefined };
}
