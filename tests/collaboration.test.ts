import { describe, expect, it } from "vitest";
import { canMessage, directThreadsFor, ideasFor, messagesIn, teamNotesFor, threadIdFor } from "@/core/domain/collab";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import { createDemoAdapter } from "@/data/demo/adapter";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";
import { createMemoryStorage } from "@/data/demo/storage";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const iso = NOW.toISOString();
const team = DEMO_IDS.physicsTeam;

async function demo() {
  const adapter = createDemoAdapter({ storage: createMemoryStorage(), now: () => NOW });
  const loaded = await adapter.load();
  if (!loaded.ok) throw new Error("load failed");
  return adapter;
}
const snap = async (a: Awaited<ReturnType<typeof demo>>) => {
  const r = await a.load();
  if (!r.ok) throw new Error("load failed");
  return r.value.snapshot;
};

describe("collaboration data", () => {
  it("the demo seed carries labelled sample conversations that validate", () => {
    const ws = createDemoSeed({ now: NOW });
    expect(WorkspaceSnapshotSchema.safeParse(ws).success).toBe(true);
    expect(ws.messages.length).toBeGreaterThan(0);
    expect(ws.teamNotes.length).toBeGreaterThan(0);
    expect(ws.ideas.length).toBeGreaterThan(0);
  });

  it("a team member can post in team chat and everyone in the team reads it in order", async () => {
    const a = await demo();
    const r = await a.create("messages", { id: "msg-t1", scope: "team", scopeId: team, authorId: DEMO_IDS.riya, body: "Draft is up", createdAt: iso });
    expect(r.ok).toBe(true);
    await a.switchDemoUser(DEMO_IDS.aarav);
    const list = messagesIn(await snap(a), "team", team);
    expect(list.at(-1)?.id).toBe("msg-t1");
    for (let i = 1; i < list.length; i++) expect(Date.parse(list[i]!.createdAt)).toBeGreaterThanOrEqual(Date.parse(list[i - 1]!.createdAt));
  });

  it("someone outside the team can neither post in nor read its chat, notes or ideas", async () => {
    const a = await demo();
    await a.switchDemoUser(DEMO_IDS.kabir);
    const r = await a.create("messages", { id: "msg-x", scope: "team", scopeId: team, authorId: DEMO_IDS.kabir, body: "hi", createdAt: iso });
    expect(r.ok ? "ok" : r.error.code).toBe("FORBIDDEN");
    const ws = await snap(a);
    expect(messagesIn(ws, "team", team)).toEqual([]);
    expect(teamNotesFor(ws, team)).toEqual([]);
    expect(ideasFor(ws, team)).toEqual([]);
  });

  it("nobody can post as someone else", async () => {
    const a = await demo();
    const r = await a.create("messages", { id: "msg-y", scope: "team", scopeId: team, authorId: DEMO_IDS.aarav, body: "not me", createdAt: iso });
    expect(r.ok ? "ok" : r.error.code).toBe("FORBIDDEN");
  });

  it("task comments are open to the task's team only and notify the assignee", async () => {
    const a = await demo();
    const ws0 = await snap(a);
    const assigned = ws0.assignments.find((x) => x.taskId === DEMO_IDS.taskResearch)!;
    expect(assigned.memberId).toBe(DEMO_IDS.nisha);
    const r = await a.create("messages", { id: "msg-c1", scope: "task", scopeId: DEMO_IDS.taskResearch, authorId: DEMO_IDS.riya, body: "Can you share the sources?", createdAt: iso });
    expect(r.ok).toBe(true);
    const ws = await snap(a);
    expect(ws.notifications.some((n) => n.recipientId === DEMO_IDS.nisha && n.eventType === "task_comment" && n.entityId === DEMO_IDS.taskResearch)).toBe(true);
    expect(ws.notifications.some((n) => n.recipientId === DEMO_IDS.riya && n.eventKey === "comment:msg-c1")).toBe(false);
    await a.switchDemoUser(DEMO_IDS.dev);
    const r2 = await a.create("messages", { id: "msg-c2", scope: "task", scopeId: DEMO_IDS.taskData, authorId: DEMO_IDS.dev, body: "?", createdAt: iso });
    expect(r2.ok ? "ok" : r2.error.code).toBe("FORBIDDEN");
  });

  it("only the author edits a message, and only its text", async () => {
    const a = await demo();
    await a.create("messages", { id: "msg-e", scope: "team", scopeId: team, authorId: DEMO_IDS.riya, body: "typo", createdAt: iso });
    expect((await a.update("messages", "msg-e", { body: "fixed", editedAt: iso })).ok).toBe(true);
    const moved = await a.update("messages", "msg-e", { scopeId: DEMO_IDS.impossibleTeam });
    expect(moved.ok ? "ok" : moved.error.code).toBe("FORBIDDEN");
    await a.switchDemoUser(DEMO_IDS.aarav);
    const other = await a.update("messages", "msg-e", { body: "hijack", editedAt: iso });
    expect(other.ok ? "ok" : other.error.code).toBe("FORBIDDEN");
  });

  it("a removed message keeps its place but loses its text", async () => {
    const a = await demo();
    await a.create("messages", { id: "msg-d", scope: "team", scopeId: team, authorId: DEMO_IDS.riya, body: "oops", createdAt: iso });
    const r = await a.update("messages", "msg-d", { body: "", deletedAt: iso });
    expect(r.ok).toBe(true);
    const m = messagesIn(await snap(a), "team", team).find((x) => x.id === "msg-d");
    expect(m?.body).toBe("");
    expect(m?.deletedAt).toBe(iso);
  });
});

describe("direct messages", () => {
  it("opens a thread only with someone who shares a team or class", () => {
    const ws = createDemoSeed({ now: NOW });
    expect(canMessage(ws, DEMO_IDS.kabir)).toBe(true);
    const stranger: WorkspaceSnapshot = {
      ...ws,
      profiles: [...ws.profiles, { ...ws.profiles.find((p) => p.id === DEMO_IDS.kabir)!, id: "member-stranger", displayName: "Stranger" }],
    };
    expect(canMessage(stranger, "member-stranger")).toBe(false);
    expect(canMessage(ws, ws.currentUserId)).toBe(false);
  });

  it("thread ids are the same whoever starts the conversation", () => {
    expect(threadIdFor("member-b", "member-a")).toBe(threadIdFor("member-a", "member-b"));
  });

  it("the two participants read a DM, a third person does not, and the recipient is notified", async () => {
    const a = await demo();
    const tid = threadIdFor(DEMO_IDS.riya, DEMO_IDS.kabir);
    const t = await a.create("directThreads", { id: tid, memberIds: [DEMO_IDS.kabir, DEMO_IDS.riya].sort(), createdAt: iso, readAt: {} });
    expect(t.ok).toBe(true);
    expect((await a.create("messages", { id: "dm-1", scope: "direct", scopeId: tid, authorId: DEMO_IDS.riya, body: "Want to join physics?", createdAt: iso })).ok).toBe(true);
    let ws = await snap(a);
    expect(ws.notifications.some((n) => n.recipientId === DEMO_IDS.kabir && n.eventType === "message_received" && n.entityId === tid)).toBe(true);
    await a.switchDemoUser(DEMO_IDS.kabir);
    ws = await snap(a);
    expect(messagesIn(ws, "direct", tid).map((m) => m.id)).toEqual(["dm-1"]);
    expect(directThreadsFor(ws).find((x) => x.thread.id === tid)?.unread).toBe(1);
    expect((await a.update("directThreads", tid, { readAt: { [DEMO_IDS.kabir]: iso } })).ok).toBe(true);
    expect(directThreadsFor(await snap(a)).find((x) => x.thread.id === tid)?.unread).toBe(0);
    await a.switchDemoUser(DEMO_IDS.nisha);
    ws = await snap(a);
    expect(messagesIn(ws, "direct", tid)).toEqual([]);
    const spy = await a.create("messages", { id: "dm-2", scope: "direct", scopeId: tid, authorId: DEMO_IDS.nisha, body: "hi", createdAt: iso });
    expect(spy.ok ? "ok" : spy.error.code).toBe("FORBIDDEN");
  });

  it("a participant can only mark their own side of a thread as read", async () => {
    const a = await demo();
    const tid = threadIdFor(DEMO_IDS.riya, DEMO_IDS.aarav);
    await a.create("directThreads", { id: tid, memberIds: [DEMO_IDS.aarav, DEMO_IDS.riya].sort(), createdAt: iso, readAt: {} });
    const r = await a.update("directThreads", tid, { readAt: { [DEMO_IDS.aarav]: iso } });
    expect(r.ok ? "ok" : r.error.code).toBe("FORBIDDEN");
  });
});

describe("shared notes and ideas", () => {
  it("any team member edits a shared note and the editor is recorded", async () => {
    const a = await demo();
    const note = { id: "tn-x", teamId: team, title: "Method", body: "Step 1", createdById: DEMO_IDS.riya, updatedById: DEMO_IDS.riya, createdAt: iso, updatedAt: iso };
    expect((await a.create("teamNotes", note)).ok).toBe(true);
    await a.switchDemoUser(DEMO_IDS.nisha);
    expect((await a.update("teamNotes", "tn-x", { body: "Step 1\nStep 2", updatedById: DEMO_IDS.nisha, updatedAt: iso })).ok).toBe(true);
    const forged = await a.update("teamNotes", "tn-x", { body: "x", updatedById: DEMO_IDS.riya, updatedAt: iso });
    expect(forged.ok ? "ok" : forged.error.code).toBe("FORBIDDEN");
  });

  it("members vote only for themselves; only the owner or a manager adopts an idea", async () => {
    const a = await demo();
    const idea = { id: "idea-x", teamId: team, authorId: DEMO_IDS.riya, title: "Use a phone slow-mo camera", status: "open", votes: [], createdAt: iso };
    expect((await a.create("ideas", idea)).ok).toBe(true);
    await a.switchDemoUser(DEMO_IDS.aarav);
    expect((await a.update("ideas", "idea-x", { votes: [DEMO_IDS.aarav] })).ok).toBe(true);
    const stuffed = await a.update("ideas", "idea-x", { votes: [DEMO_IDS.aarav, DEMO_IDS.nisha] });
    expect(stuffed.ok ? "ok" : stuffed.error.code).toBe("FORBIDDEN");
    const adopt = await a.update("ideas", "idea-x", { status: "adopted" });
    expect(adopt.ok ? "ok" : adopt.error.code).toBe("FORBIDDEN");
    await a.switchDemoUser(DEMO_IDS.riya);
    expect((await a.update("ideas", "idea-x", { status: "adopted" })).ok).toBe(true);
  });
});
