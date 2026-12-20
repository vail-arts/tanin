import { describe, expect, it } from "vitest";
import { isSafeExternalUrl, isSafeInternalPath, NAV_ITEMS, resolveDeepLink, routeFor } from "@/core/routes";
import { createDemoSeed } from "@/data/demo/seed";

const seed = createDemoSeed({ now: new Date("2026-12-19T03:00:00.000Z") });

describe("routeFor", () => {
  it("keeps demo and live in separate namespaces", () => {
    expect(routeFor("demo", "planner")).toBe("/demo/planner");
    expect(routeFor("live", "planner")).toBe("/app/planner");
    expect(routeFor("demo", "home")).toBe("/demo");
    expect(routeFor("live", "home")).toBe("/app");
  });

  it("encodes entity ids", () => {
    expect(routeFor("demo", "team", "a b/c")).toBe("/demo/teams/a%20b%2Fc");
  });

  it("refuses to build an entity route without an id", () => {
    expect(() => routeFor("demo", "team")).toThrow();
  });
});

describe("NAV_ITEMS", () => {
  it("lists the primary sections in the specified order", () => {
    expect(NAV_ITEMS.map((n) => n.label)).toEqual(["Home", "Planner", "Teams", "Classroom", "Calendar", "People", "Messages", "More"]);
  });
});

describe("isSafeInternalPath", () => {
  it.each(["/demo/planner", "/demo/teams/team-physics?task=task-slides", "/"])("accepts %s", (p) => {
    expect(isSafeInternalPath(p)).toBe(true);
  });

  it.each(["//evil.example", "https://evil.example", "javascript:alert(1)", "demo/planner", "/\\evil.example", ""])(
    "rejects %s",
    (p) => {
      expect(isSafeInternalPath(p)).toBe(false);
    },
  );
});

describe("isSafeExternalUrl", () => {
  it("only allows https URLs", () => {
    expect(isSafeExternalUrl("https://example.org/hackathon")).toBe(true);
    expect(isSafeExternalUrl("http://example.org")).toBe(false);
    expect(isSafeExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl("not a url")).toBe(false);
  });
});

describe("resolveDeepLink", () => {
  it("opens a project task inside its team", () => {
    const task = seed.tasks.find((t) => t.projectId === seed.teams[0]!.projectId)!;
    const link = resolveDeepLink("demo", { type: "task", id: task.id }, seed);
    expect(link).toEqual({ ok: true, href: `/demo/teams/${seed.teams[0]!.id}?task=${task.id}` });
  });

  it("opens an announcement inside its classroom", () => {
    const a = seed.announcements[0]!;
    const link = resolveDeepLink("demo", { type: "announcement", id: a.id }, seed);
    expect(link).toEqual({ ok: true, href: `/demo/classroom/${a.classroomId}?announcement=${a.id}` });
  });

  it("returns a not-found state with a back route for a missing entity", () => {
    expect(resolveDeepLink("demo", { type: "team", id: "does-not-exist" }, seed)).toEqual({
      ok: false,
      reason: "not_found",
      backHref: "/demo/teams",
    });
  });
});

describe("messages deep links", () => {
  it("a direct-message notification opens its thread, and only for a participant", async () => {
    const { createDemoSeed } = await import("@/data/demo/seed");
    const { resolveDeepLink } = await import("@/core/routes");
    const ws = createDemoSeed({ now: new Date("2026-12-19T08:53:00.000Z") });
    const thread = ws.directThreads[0]!;
    expect(resolveDeepLink("demo", { type: "direct", id: thread.id }, ws)).toEqual({ ok: true, href: `/demo/messages?thread=${encodeURIComponent(thread.id)}` });
    expect(resolveDeepLink("demo", { type: "direct", id: thread.id }, { ...ws, currentUserId: "member-kabir" }).ok).toBe(false);
  });
});
