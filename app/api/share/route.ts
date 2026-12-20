import { randomBytes, randomUUID, createHash, createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { INVITATION_TTL_MS, IsoTimeSchema, WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import { createTeam } from "@/data/demo/services";
import { execute } from "@/data/live/commands";
import { addPeer } from "@/data/live/peer";
import { acting, save, visible, type Division } from "@/data/live/workspace";

const table = "tanin_shared_spaces";
const digest = (key: string) => createHash("sha256").update(key).digest("hex");
const token = () => randomBytes(32).toString("hex");
const keySchema = z.string().regex(/^[a-f0-9]{64}$/);
const teamSchema = z.object({
  name: z.string().trim().min(1).max(120), purpose: z.string().max(300).optional(), dueAt: IsoTimeSchema,
});
type Room = {
  id: string; revision: number; document: Division;
  members: Record<string, string>; invitations: Record<string, number>;
};
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const ok = (value: unknown) => reply({ ok: true, value });
const fail = (message: string, code = "VALIDATION", status = 400) =>
  reply({ ok: false, error: { code, message } }, status);
const denied = () => fail("Team access unavailable. Check your invite or return to your personal workspace.", "FORBIDDEN", 403);

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) return fail("Sharing is unavailable.", "LIVE_UNAVAILABLE", 503);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return denied();
  try {
    const raw = await request.text();
    if (raw.length > 80000) return fail("Request too large.", "VALIDATION", 413);
    const { op, args, space, key } = z.object({
      op: z.string().max(40), args: z.array(z.unknown()).max(3),
      space: z.uuid().optional(), key: keySchema.optional(),
    }).strict().parse(JSON.parse(raw));
    const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const redeem = op === "acceptCode" || op === "previewCode";
    const category = op === "startTeam" ? "start" : redeem ? "redeem" : op === "makeCode" ? "invite"
      : op === "create" && args[0] === "messages" ? "chat" : null;
    if (category) {
      const ip = request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-real-ip") ?? "local";
      const subject_hash = createHmac("sha256",secret).update(category+":"+ip).digest("hex");
      const limit = await db.rpc("tanin_share_allow", { subject_hash, quota: category === "start" ? 10 : 60 }).throwOnError();
      if (!limit.data) return fail("Too many attempts. Try again in a minute.", "CONFLICT", 429);
    }
    if (op === "startTeam") {
      const input = teamSchema.parse(args[0]);
      const now = new Date();
      if (Date.parse(input.dueAt) - now.getTime() > 366 * 86400000) return fail("Choose a deadline within one year.");
      const id = randomUUID(), user = randomUUID(), memberKey = token();
      const doc = addPeer(null, user, args[1], input.dueAt, now);
      const team = createTeam(doc.workspace, input, now.getTime());
      if (!team.ok) return reply(team);
      await db.from(table).insert({
        id, document: save(doc, WorkspaceSnapshotSchema.parse(team.next)), members: { [digest(memberKey)]: user },
      }).throwOnError();
      return ok({ space: id, key: memberKey, name: input.name });
    }
    const parts = redeem ? z.string().length(101).parse(args[0]).split(".") : [];
    const id = redeem ? z.uuid().parse(parts[0]) : space;
    const hash = redeem ? digest(keySchema.parse(parts[1])) : key && digest(key);
    if (!id || !hash) return denied();
    const { data } = await db.from(table).select("*").eq("id", id).maybeSingle().throwOnError();
    if (!data) return denied();
    const row: Room = data;
    const now = new Date();
    const doc = row.document;
    const team = doc.workspace.teams[0]!;
    const invitations = Object.fromEntries(Object.entries(row.invitations).filter(([,exp]) => exp > now.getTime()));
    let result: unknown;
    if (redeem) {
      if (!invitations[hash]) return fail("Invite invalid, used or expired.", "EXPIRED", 403);
      if (Date.parse(team.dueAt) <= now.getTime()) return fail("The project deadline has passed.");
      if (op === "previewCode") return ok({ name: team.name, dueAt: team.dueAt });
      if (args[2] !== team.dueAt) return fail("Deadline changed. Check your code again.");
      const user = randomUUID(), memberKey = token();
      row.document = addPeer(doc, user, args[1], team.dueAt, now);
      row.members[digest(memberKey)] = user;
      delete invitations[hash];
      result = { ok: true, value: { space: id, key: memberKey, name: team.name } };
    } else {
      const user = row.members[hash];
      if (!user) return denied();
      const seat = { user, team: team.id };
      const ws = acting(doc, seat);
      if (op === "load") return ok({ snapshot: visible(ws, now), notice: "restored", persistence: "server" });
      if (op === "makeCode") {
        if (!ws.teamMembers.some(m => m.teamId === team.id && m.profileId === user && m.role === "owner")) return denied();
        if (Object.keys(invitations).length >= 40) return fail("Too many outstanding invitations.");
        const code = token();
        invitations[digest(code)] = now.getTime() + INVITATION_TTL_MS;
        result = { ok: true, value: id+"."+code };
      } else {
        if (["createTeam","sendInvitation","respondToInvitation","cancelInvitation"].includes(op)) return denied();
        const change = await execute(doc, seat, op, args, now);
        if (!change.next) return reply(change.result);
        row.document = change.next;
        result = change.result;
      }
    }
    // The code, new member and snapshot commit together. A concurrent redemption cannot also succeed.
    const write = await db.from(table).update({
      members: row.members, invitations, document: row.document, revision: row.revision+1,
    }).eq("id", id).eq("revision", row.revision).select("id").maybeSingle().throwOnError();
    if (!write.data) return fail("The team changed. Please retry.", "STALE_REVISION", 409);
    return reply(result);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError)
      return fail("Check the invite code and submitted details.");
    return fail("Could not save team data. Please retry.", "STORAGE", 503);
  }
}
