import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { execute } from "@/data/live/commands";
import { acting, join, visible, type Division, type Seat } from "@/data/live/workspace";

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (code: string, message: string, status = 400) => reply({ok:false,error:{code,message}},status);

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) return fail("LIVE_UNAVAILABLE","Live workspace is not configured.",503);
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return fail("FORBIDDEN","Sign in first.",401);
  try {
    const db = createClient(url, secret, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data:{user},error} = await db.auth.getUser(token);
    if (error || !user?.email_confirmed_at) return fail("FORBIDDEN","Verify your email and sign in.",401);
    const body = await request.text();
    if (body.length > 64000) return fail("VALIDATION","Request too large.",413);
    const {op,args,actor} = z.object({op:z.string(),args:z.array(z.unknown()).max(3),actor:z.string()}).parse(JSON.parse(body));
    if (actor !== user.id) return fail("FORBIDDEN","Account changed. Refresh the page.",403);
    const seatRow = await db.from("tanin_seats").select("*").eq("user_id",user.id).maybeSingle().throwOnError();
    const access = seatRow.data;
    if (!access) return fail("FORBIDDEN","Ask your school to issue a classroom invitation for your account ID.",403);
    const joining = !access.accepted_at;
    if (joining && Date.parse(access.issued_at)+43200000 <= Date.now()) return fail("EXPIRED","Classroom invitation expired. Request another.",403);
    const {data:row} = await db.from("tanin_divisions").select("*,tanin_classes!inner(*)").eq("id",access.division_id).single().throwOnError();
    const c = row.tanin_classes;
    const seat: Seat = {user:user.id, division:row.id, school:c.school_id, grade:c.grade, stream:c.stream, section:row.section, role:access.role};
    if (op === "status") return reply({ok:true,value:{joining, name:c.grade+" "+c.stream+" "+row.section, role:seat.role}});
    if (joining !== (op === "join")) return fail("FORBIDDEN","Check your classroom membership.",403);
    const now = new Date();
    const doc: Division = row.document;
    if (op === "load") return reply({ok:true,value:{snapshot:visible(acting(doc,seat),now),notice:"restored",persistence:"server"}});
    let next: Division | undefined;
    let result: unknown;
    try {
      if (joining) {
        next = join(doc,seat,args[0] as Parameters<typeof join>[2],now);
        result = {ok:true,value:visible(next.workspace,now)};
      } else {
        ({next,result} = await execute(doc,seat,op,args,now));
      }
    } catch {
      return fail("VALIDATION","Check the submitted fields and try again.");
    }
    if (next) {
      const saved = await db.rpc("tanin_commit",{actor:user.id,division:row.id,expected:row.revision,payload:next,joining,expected_role:seat.role}).throwOnError();
      if (!saved.data) return fail("STALE_REVISION","Workspace changed. Refresh and retry.",409);
    }
    return reply(result);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError) return fail("VALIDATION","Invalid request.");
    return fail("STORAGE","Workspace unavailable. Check the database configuration or retry.",503);
  }
}
