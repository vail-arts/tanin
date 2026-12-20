import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/workspace/route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("binds the workspace to the verified account and commits onboarding through the database RPC", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  const user = "11111111-1111-4111-8111-111111111111";
  const seat = {
    user_id: user,
    role: "student",
    division_id: "d",
    issued_at: new Date().toISOString(),
    accepted_at: null as string | null,
  };
  const division = {
    id: "d",
    revision: 0,
    section: "B",
    tanin_classes: { school_id: "s", grade: 12, stream: "Science" },
    document: null,
  };
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    requests.push(path);
    if (path === "/auth/v1/user") return Response.json({ id: user, email_confirmed_at: "2026-01-01T00:00:00Z" });
    if (path === "/rest/v1/tanin_seats") return Response.json([seat]);
    if (path === "/rest/v1/tanin_divisions") return Response.json(division);
    if (path === "/rest/v1/rpc/tanin_commit") {
      const params = JSON.parse(String(init?.body));
      if (params.actor !== user || params.expected !== division.revision || params.expected_role !== "student")
        return Response.json(false);
      division.document = params.payload;
      division.revision++;
      seat.accepted_at = new Date().toISOString();
      return Response.json(true);
    }
    return Response.json({}, { status: 404 });
  });
  const post = async (op: string, args: unknown[] = [], actor = user) =>
    POST(
      new Request("http://localhost/api/workspace", {
        method: "POST",
        headers: { authorization: "Bearer test" },
        body: JSON.stringify({ op, args, actor }),
      }),
    );
  expect((await post("load", [], "someone-else")).status).toBe(403);
  expect(requests).toEqual(["/auth/v1/user"]);
  expect((await post("load")).status).toBe(403);
  const status = await (await post("status")).json();
  expect((await post("join", [{}, "stale"])).status).toBe(409);
  const joined = await post("join", [
    {
      displayName: "Test",
      timeZone: "UTC",
      skills: [],
      subjects: ["Math"],
      exams: [],
      chapters: [],
      interests: [],
      commitments: [],
      freeTime: [],
      role: "teacher",
    },
    status.value.invitation,
  ]);
  expect(await joined.json()).toMatchObject({
    ok: true,
    value: { mode: "live", currentUserId: user, classroomMembers: [{ role: "student" }] },
  });
  expect((await post("join")).status).toBe(403);
  expect(await (await post("load")).json()).toMatchObject({
    ok: true,
    value: { persistence: "server", snapshot: { currentUserId: user } },
  });
});
