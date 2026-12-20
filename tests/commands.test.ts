import { describe, expect, it } from "vitest";
import { COMMAND_INTENTS, COMMAND_REGISTRY, handleCommand, parseCommand, planCommandAction } from "@/core/commands";
import { CommandResultSchema } from "@/core/domain/schemas";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { startTimer } from "@/core/timers";
import { createDemoSeed, DEMO_IDS } from "@/data/demo/seed";

const NOW = new Date("2026-12-19T08:53:00.000Z"); // 14:23 in Asia/Kolkata
const ws0 = createDemoSeed({ now: NOW });
const ctx = (ws: WorkspaceSnapshot = ws0) => ({ mode: "demo" as const, actingUserId: ws.currentUserId, now: NOW.toISOString(), workspace: ws });
const run = (input: Parameters<typeof handleCommand>[0], ws?: WorkspaceSnapshot) => {
  const res = handleCommand(input, ctx(ws));
  expect(CommandResultSchema.safeParse(res).success).toBe(true);
  return res;
};

const SPEC_INTENTS = [
  "SHOW_TODAY", "FIND_TASK", "SHOW_EXAMS", "CHAPTER_PROGRESS", "DEADLINE", "SHOW_OPPORTUNITIES",
  "SHOW_WORKLOAD", "TEAM_WORKLOAD", "PREVIEW_BALANCE", "ADD_TASK", "SET_REMINDER", "START_TIMER",
  "STOP_TIMER", "STOPWATCH", "SHOW_TIMETABLE", "OPEN_SECTION", "SUGGEST_TOOL", "HELP",
];

describe("command registry", () => {
  it("names every intent from BOPS_SPEC.md exactly once, all available", () => {
    expect([...COMMAND_INTENTS].sort()).toEqual([...SPEC_INTENTS].sort());
    expect(COMMAND_REGISTRY.map((c) => c.intent).sort()).toEqual([...SPEC_INTENTS].sort());
    expect(COMMAND_REGISTRY.every((c) => c.status === "available")).toBe(true);
  });
});

describe("parser", () => {
  it.each([
    ["What do I have today?", "SHOW_TODAY"],
    ["find my physics project", "FIND_TASK"],
    ["When is Physics exam?", "SHOW_EXAMS"],
    ["How many Physics chapters are left?", "CHAPTER_PROGRESS"],
    ["what is my next deadline", "DEADLINE"],
    ["Show my hackathons", "SHOW_OPPORTUNITIES"],
    ["Am I overloaded?", "SHOW_WORKLOAD"],
    ["Check my team's workload", "TEAM_WORKLOAD"],
    ["Rebalance my team", "PREVIEW_BALANCE"],
    ["Add math revision tomorrow", "ADD_TASK"],
    ["Remind me at 7 PM", "SET_REMINDER"],
    ["Start a 40 minute timer", "START_TIMER"],
    ["stop my timer", "STOP_TIMER"],
    ["Start stopwatch", "STOPWATCH"],
    ["My timetable tomorrow", "SHOW_TIMETABLE"],
    ["Open calendar", "OPEN_SECTION"],
    ["Help with coding", "SUGGEST_TOOL"],
    ["What can you do?", "HELP"],
  ])("%s -> %s", (text, intent) => {
    expect(parseCommand(text).intent).toBe(intent);
  });

  it("returns no intent for open-ended questions", () => {
    expect(parseCommand("what is the meaning of life").intent).toBeNull();
  });
});

describe("handlers use real workspace records", () => {
  it("SHOW_TODAY lists today's items with a planner route", () => {
    const res = run("What do I have today?");
    expect(res.kind).toBe("list");
    expect(res.message).toMatch(/Motion in a plane/);
    expect(res.actions.some((a) => a.route === "/demo/planner")).toBe(true);
  });

  it("SHOW_EXAMS gives the confirmed date and keeps a tentative one labelled", () => {
    expect(run("When is Physics exam?").message).toMatch(/Physics unit test.*confirmed/i);
    expect(run("when is chemistry exam").message).toMatch(/tentative/i);
  });

  it("CHAPTER_PROGRESS counts chapters and names what is left", () => {
    const res = run("How many Physics chapters are left?");
    expect(res.message).toMatch(/2 of 4/);
    expect(res.message).toMatch(/Laws of motion/);
  });

  it("CHAPTER_PROGRESS asks which subject when none is named", () => {
    expect(run("how many chapters are left").kind).toBe("clarify");
  });

  it("SHOW_WORKLOAD reports Riya's computed overload, not an opinion", () => {
    const res = run("Am I overloaded?");
    expect(res.message).toMatch(/180 min assigned/);
    expect(res.message).toMatch(/90 min available/);
    expect(res.message).toMatch(/over by 90 min/i);
  });

  it("TEAM_WORKLOAD asks which team when the student has several", () => {
    const res = run("Check my team's workload");
    expect(res.kind).toBe("clarify");
    expect(run("check workload for physics project").message).toMatch(/Riya/);
  });

  it("PREVIEW_BALANCE summarises the engine preview and links to the team page to apply", () => {
    const res = run("rebalance physics project");
    expect(res.message).toMatch(/unassigned/);
    expect(res.actions[0]!.route).toBe(`/demo/teams/${DEMO_IDS.physicsTeam}?preview=1`);
  });

  it("FIND_TASK offers choices when several tasks match", () => {
    const res = run("find task slides");
    expect(res.kind === "list" || res.kind === "info").toBe(true);
    const many = run("find motion");
    expect(many.kind).toBe("clarify");
    expect(many.actions.length).toBeGreaterThan(1);
  });

  it("ADD_TASK drafts a task for tomorrow and asks to confirm", () => {
    const res = run("Add math revision tomorrow");
    expect(res.kind).toBe("confirm");
    const action = res.actions.find((a) => a.actionId === "add_personal_task")!;
    expect(action.payload).toMatchObject({ title: "Math revision" });
    expect(res.message).toMatch(/Sun 20 Dec/);
  });

  it("SET_REMINDER needs a time and confirms the exact one", () => {
    expect(run("remind me").kind).toBe("clarify");
    const res = run("Remind me at 7 PM to call Aarav");
    expect(res.kind).toBe("confirm");
    expect(res.actions[0]!.payload).toMatchObject({ title: "Call Aarav", remindAt: "2026-12-19T13:30:00.000Z" });
  });

  it("SET_REMINDER refuses a time already past today by moving it to tomorrow, and says so", () => {
    const res = run("remind me at 9 am to revise");
    expect(res.actions[0]!.payload).toMatchObject({ remindAt: "2026-12-20T03:30:00.000Z" });
    expect(res.message).toMatch(/tomorrow/i);
  });

  it("START_TIMER validates the duration and asks before replacing a running timer", () => {
    expect(run("start a 0 minute timer").kind).toBe("error");
    expect(run("start a 2000 minute timer").kind).toBe("error");
    const fresh = run("Start a 40 minute timer");
    expect(fresh.kind).toBe("success");
    expect(fresh.actions[0]).toMatchObject({ actionId: "start_timer", payload: { minutes: 40 } });
    const busy: WorkspaceSnapshot = { ...ws0, timers: [startTimer({ id: "tm1", ownerId: ws0.currentUserId, minutes: 10, now: NOW.getTime() })] };
    expect(run("Start a 40 minute timer", busy).kind).toBe("confirm");
  });

  it("STOP_TIMER says so when nothing runs", () => {
    expect(run("stop my timer").kind).toBe("info");
  });

  it("OPEN_SECTION returns a safe in-app route", () => {
    expect(run("Open calendar").actions[0]!.route).toBe("/demo/calendar");
  });

  it("SUGGEST_TOOL returns outbound https links, not answers", () => {
    const res = run("Help with coding");
    expect(res.kind).toBe("list");
    expect(JSON.stringify(res.data)).toMatch(/https:\/\//);
  });

  it("unsupported questions get the list of things BOPS can do", () => {
    const res = run("what is the meaning of life");
    expect(res.kind).toBe("unsupported");
    expect(res.actions.length).toBeGreaterThan(0);
  });

  it("structured quick actions skip text parsing", () => {
    expect(run({ intent: "DEADLINE" }).kind).toMatch(/info|list/);
    expect(run({ intent: "START_TIMER", params: { minutes: 25 } }).actions[0]!.payload).toMatchObject({ minutes: 25 });
  });
});

describe("planCommandAction turns a confirmed action into validated adapter operations", () => {
  it("add_personal_task creates a personal task for the acting user", () => {
    const ops = planCommandAction({ actionId: "add_personal_task", payload: { title: "Math revision", dueAt: "2026-12-20T12:30:00.000Z" } }, ws0, NOW.getTime(), "x1");
    expect(ops).toEqual([{ op: "create", collection: "personalTasks", record: expect.objectContaining({ id: "x1", ownerId: ws0.currentUserId, title: "Math revision", status: "todo" }) }]);
  });

  it("start_timer stops a running timer before starting the new one", () => {
    const running = startTimer({ id: "tm1", ownerId: ws0.currentUserId, minutes: 10, now: NOW.getTime() });
    const ops = planCommandAction({ actionId: "start_timer", payload: { minutes: 40 } }, { ...ws0, timers: [running] }, NOW.getTime() + 60_000, "tm2");
    expect(ops.map((o) => o.op)).toEqual(["update", "create"]);
  });

  it("rejects unknown actions", () => {
    expect(() => planCommandAction({ actionId: "drop_tables", payload: {} }, ws0, NOW.getTime(), "x")).toThrow();
  });
});

it("never starts a timer using the tail of a negative or fractional value", () => {
  for (const text of ["start a -5 minute timer", "start a 1.5 minute timer", "start a -2 hour timer"]) {
    expect(run(text).kind).toBe("error");
  }
  expect(run("start a 1.5 hour timer").actions[0]?.payload).toEqual({minutes:90});
  expect(run("remind me at 14 pm to study").actions).toEqual([]);
});
