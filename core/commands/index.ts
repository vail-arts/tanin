/**
 * BOPS command engine (docs/BOPS_SPEC.md "Supported command registry").
 * Deterministic and rule-based: no LLM, no network. Text is normalised and matched against fixed patterns; quick
 * actions pass exact parameters instead. Handlers read the same workspace records and workload service as the UI.
 * Mutations are never performed here: they come back as actions that the UI confirms and runs through the adapter,
 * using planCommandAction so the same validation applies.
 */
import { agenda, myTeams, nextDeadline, todayItems, type TimelineItem } from "@/core/domain/selectors";
import { addLocalDays, formatMinutes, getZonedParts, toMs, zonedTimeToUtc } from "@/core/domain/time";
import type { AppMode, CollectionKey, CommandAction, CommandResult, WorkspaceSnapshot } from "@/core/domain/types";
import { isSafeExternalUrl } from "@/core/domain/urls";
import { routeFor, type SectionKey } from "@/core/routes";
import { MAX_TIMER_MINUTES, pauseTimer, resumeTimer, startStopwatch, startTimer, stopTimer } from "@/core/timers";
import { memberWorkload, teamPreview, teamWorkload } from "@/core/workload/app";

export const COMMAND_INTENTS = [
  "SHOW_TODAY",
  "FIND_TASK",
  "SHOW_EXAMS",
  "CHAPTER_PROGRESS",
  "DEADLINE",
  "SHOW_OPPORTUNITIES",
  "SHOW_WORKLOAD",
  "TEAM_WORKLOAD",
  "PREVIEW_BALANCE",
  "ADD_TASK",
  "SET_REMINDER",
  "START_TIMER",
  "STOP_TIMER",
  "STOPWATCH",
  "SHOW_TIMETABLE",
  "OPEN_SECTION",
  "SUGGEST_TOOL",
  "HELP",
] as const;
export type CommandIntent = (typeof COMMAND_INTENTS)[number];

export interface CommandDefinition {
  readonly intent: CommandIntent;
  readonly example: string;
  /** Mutating intents confirm before saving and go through the same adapter as the UI. */
  readonly mutates: boolean;
  readonly status: "planned" | "available";
}

export const COMMAND_REGISTRY: readonly CommandDefinition[] = [
  { intent: "SHOW_TODAY", example: "What do I have today?", mutates: false, status: "available" },
  { intent: "FIND_TASK", example: "Find my chemistry project", mutates: false, status: "available" },
  { intent: "SHOW_EXAMS", example: "When is Physics exam?", mutates: false, status: "available" },
  { intent: "CHAPTER_PROGRESS", example: "How many Physics chapters are left?", mutates: false, status: "available" },
  { intent: "DEADLINE", example: "What is my next deadline?", mutates: false, status: "available" },
  { intent: "SHOW_OPPORTUNITIES", example: "Show my hackathons", mutates: false, status: "available" },
  { intent: "SHOW_WORKLOAD", example: "Am I overloaded?", mutates: false, status: "available" },
  { intent: "TEAM_WORKLOAD", example: "Check my team's workload", mutates: false, status: "available" },
  { intent: "PREVIEW_BALANCE", example: "Rebalance my team", mutates: false, status: "available" },
  { intent: "ADD_TASK", example: "Add math revision tomorrow", mutates: true, status: "available" },
  { intent: "SET_REMINDER", example: "Remind me at 7 PM", mutates: true, status: "available" },
  { intent: "START_TIMER", example: "Start a 40 minute timer", mutates: true, status: "available" },
  { intent: "STOP_TIMER", example: "Stop my timer", mutates: true, status: "available" },
  { intent: "STOPWATCH", example: "Start stopwatch", mutates: true, status: "available" },
  { intent: "SHOW_TIMETABLE", example: "My timetable tomorrow", mutates: false, status: "available" },
  { intent: "OPEN_SECTION", example: "Open calendar", mutates: false, status: "available" },
  { intent: "SUGGEST_TOOL", example: "Help with coding", mutates: false, status: "available" },
  { intent: "HELP", example: "What can you do?", mutates: false, status: "available" },
];

/** Exact-parameter alternative to free text (quick actions). */
export interface StructuredCommand {
  readonly intent: CommandIntent;
  readonly params?: Readonly<Record<string, string | number | boolean>>;
}

export interface CommandContext {
  readonly mode: AppMode;
  readonly actingUserId: string;
  readonly now: string;
  readonly workspace: WorkspaceSnapshot;
}

export interface ParsedCommand {
  readonly intent: CommandIntent | null;
  readonly text: string;
  /** Original input with case kept, for titles. */
  readonly raw: string;
}

// ---------- parsing ----------

export function normalise(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/(\d)[.,](?=\d)/g, "$1.")
    .replace(/\.(?!\d)/g, " ")
    .replace(/[^a-z0-9:.'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const RULES: readonly [CommandIntent, RegExp][] = [
  ["OPEN_SECTION", /^show (my )?notifications?$/],
  ["FIND_TASK", /^show (my )?team tasks?$/],
  ["OPEN_SECTION", /^(open|go to|take me to|show me the|show the)\s+(my\s+)?(home|desk|planner|teams?|classroom|calendar|people|opportunities|settings|notifications|more|tools)\b/],
  ["FIND_TASK", /^(find|search|search for|where is|look for)\b/],
  ["SUGGEST_TOOL", /\b(help me with|help with|tool for|tools for|suggest (a )?tool|which tool)\b/],
  ["HELP", /\b(what can you do|what do you do|^help$|commands|how do i use you)\b/],
  ["STOPWATCH", /\bstop ?watch\b/],
  ["STOP_TIMER", /\b(stop|pause|resume|cancel|end)\b.*\btimer\b|\btimer\b.*\b(stop|pause|resume)\b/],
  ["START_TIMER", /\btimer\b|\bfocus for\b/],
  ["SET_REMINDER", /\bremind\b|\breminder\b/],
  ["ADD_TASK", /^(add|create|new|make)\b/],
  ["PREVIEW_BALANCE", /\b(re ?balance|balance)\b/],
  ["TEAM_WORKLOAD", /\bteam'?s?\b.*\b(work ?load|load|capacity)\b|\b(work ?load|load|capacity)\b.*\b(for|of)\b.*\b(team|project)\b/],
  ["SHOW_WORKLOAD", /\boverload(ed)?\b|\bmy work ?load\b|\bhow busy\b|\btoo much work\b|\bwork ?load\b/],
  ["CHAPTER_PROGRESS", /\bchapters?\b|\bsyllabus\b/],
  ["SHOW_EXAMS", /\bexams?\b|\btests?\b|\bpractical\b/],
  ["DEADLINE", /\bdeadlines?\b|\bdue next\b|\bdue soon\b/],
  ["SHOW_OPPORTUNITIES", /\bhackathons?\b|\bopportunit(y|ies)\b|\bcompetitions?\b|\bolympiads?\b|\bworkshops?\b/],
  ["SHOW_TIMETABLE", /\btimetable\b|\bschedule\b/],
  ["SHOW_TODAY", /\btoday\b|\bwhat do i have\b|\bmy day\b|\bagenda\b/],
];

export function parseCommand(input: string): ParsedCommand {
  const text = normalise(input);
  const raw = input.replace(/\s+/g, " ").trim();
  for (const [intent, re] of RULES) if (re.test(text)) return { intent, text, raw };
  return { intent: null, text, raw };
}

// ---------- helpers ----------

const result = (kind: CommandResult["kind"], message: string, actions: CommandAction[] = [], data?: unknown, errorCode?: string): CommandResult => ({
  kind,
  message: message.length > 500 ? `${message.slice(0, 497)}...` : message,
  actions: actions.slice(0, 6),
  ...(data === undefined ? {} : { data }),
  ...(errorCode ? { errorCode } : {}),
});

const go = (label: string, route: string): CommandAction => ({ label, route });

function dayLabel(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}
function timeLabel(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(" ", " ");
}
const when = (iso: string, tz: string) => `${dayLabel(iso, tz)}, ${timeLabel(iso, tz)}`;

function capitalise(s: string): string {
  const t = s.trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
}

function findSubject(ws: WorkspaceSnapshot, text: string, owner: string) {
  const subjects = ws.subjects.filter((s) => s.ownerId === owner);
  return subjects.find((s) => text.includes(s.name.toLowerCase())) ?? subjects.find((s) => text.includes(s.name.toLowerCase().split(" ")[0]!.slice(0, 4)) && s.name.length > 3 && text.split(" ").some((w) => w.length >= 4 && s.name.toLowerCase().startsWith(w)));
}

function findTeams(ws: WorkspaceSnapshot, text: string) {
  const mine = myTeams(ws);
  const exact = mine.filter((t) => text.includes(t.name.toLowerCase()));
  if (exact.length) return { mine, matched: exact };
  const words = text.split(" ").filter((w) => w.length >= 4 && !["team", "teams", "project", "workload", "check", "rebalance", "balance", "load", "with", "for", "the"].includes(w));
  const loose = mine.filter((t) => words.some((w) => t.name.toLowerCase().split(/\s+/).includes(w)));
  return { mine, matched: loose };
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Day offset from words like today, tomorrow, monday. Null when the text names no day. */
function dayOffset(text: string, nowMs: number, tz: string): { offset: number; words: RegExp } | null {
  if (/\bday after tomorrow\b/.test(text)) return { offset: 2, words: /\bday after tomorrow\b/ };
  if (/\btomorrow\b|\btmrw\b/.test(text)) return { offset: 1, words: /\b(tomorrow|tmrw)\b/ };
  if (/\btoday\b|\btonight\b/.test(text)) return { offset: 0, words: /\b(today|tonight)\b/ };
  const today = getZonedParts(nowMs, tz).weekday;
  for (let i = 0; i < 7; i++) {
    const re = new RegExp(`\\b(on |next )?${WEEKDAYS[i]}\\b`);
    if (re.test(text)) return { offset: ((i - today + 7) % 7) || 7, words: re };
  }
  return null;
}

/** "at 7 pm", "at 7:30pm", "at 19:00", "in 20 minutes", "in 2 hours". */
function parseClock(text: string): { kind: "at"; hour: number; minute: number; words: RegExp } | { kind: "in"; minutes: number; words: RegExp } | null {
  const rel = text.match(/\bin (\d{1,3}) ?(minutes?|mins?|m|hours?|hrs?|h)\b/);
  if (rel) {
    const n = Number(rel[1]);
    return { kind: "in", minutes: /^h/.test(rel[2]!) ? n * 60 : n, words: new RegExp(rel[0]) };
  }
  const at = text.match(/\b(?:at )?(\d{1,2})(?::(\d{2}))? ?(am|pm)\b|\bat (\d{1,2}):(\d{2})\b|\bat (\d{1,2})\b/);
  if (!at) return null;
  let hour: number;
  let minute = 0;
  if (at[1] !== undefined) {
    if (Number(at[1]) < 1 || Number(at[1]) > 12) return null;
    hour = Number(at[1]) % 12 + (at[3] === "pm" ? 12 : 0);
    minute = at[2] ? Number(at[2]) : 0;
  } else if (at[4] !== undefined) {
    hour = Number(at[4]);
    minute = Number(at[5]);
  } else {
    hour = Number(at[6]);
    if (hour >= 1 && hour <= 6) hour += 12; // "at 5" in a student's day means the evening
  }
  if (hour > 23 || minute > 59) return null;
  return { kind: "at", hour, minute, words: new RegExp(at[0]) };
}

function parseMinutes(text: string): number | null {
  if (/(?:-\s*\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)|\.\d+\s*(?:minutes?|mins?|m))\b/.test(text)) return NaN;
  const m = text.match(/\b(\d{1,4}) ?(minutes?|mins?|min|m)\b/);
  if (m) return Number(m[1]);
  const h = text.match(/\b(\d{1,2}(?:\.\d)?) ?(hours?|hrs?|h)\b/);
  if (h) return Math.round(Number(h[1]) * 60);
  if (/\bhalf (an )?hour\b/.test(text)) return 30;
  if (/\ban hour\b/.test(text)) return 60;
  return null;
}

function itemLine(i: TimelineItem, tz: string): string {
  return `${i.title} (${when(i.at, tz)}${i.tentative ? ", tentative" : ""})`;
}

const SECTION_WORDS: Record<string, SectionKey> = {
  home: "home",
  desk: "home",
  planner: "planner",
  team: "teams",
  teams: "teams",
  calendar: "calendar",
  people: "people",
  opportunities: "opportunities",
  more: "opportunities",
  tools: "opportunities",
  settings: "settings",
  notifications: "notifications",
};

export interface ToolLink {
  readonly name: string;
  readonly url: string;
  readonly why: string;
}

/** Static, configurable outbound suggestions. Not tool calls and not claims of suitability. */
export const TOOL_SUGGESTIONS: Readonly<Record<string, readonly ToolLink[]>> = {
  coding: [
    { name: "Claude", url: "https://claude.ai", why: "Explaining and reviewing code" },
    { name: "ChatGPT", url: "https://chatgpt.com", why: "Talking through a bug" },
    { name: "GitHub", url: "https://github.com", why: "Sharing code with your team" },
  ],
  revision: [
    { name: "ChatGPT", url: "https://chatgpt.com", why: "Quizzing yourself on a concept" },
    { name: "Gemini", url: "https://gemini.google.com", why: "Concept explanations" },
  ],
  research: [
    { name: "Gemini", url: "https://gemini.google.com", why: "Finding sources to check" },
    { name: "Grok", url: "https://grok.com", why: "Comparing viewpoints" },
    { name: "ChatGPT", url: "https://chatgpt.com", why: "Summarising what you found" },
  ],
  math: [{ name: "GeoGebra", url: "https://www.geogebra.org", why: "Graphs and geometry" }],
  slides: [{ name: "Canva", url: "https://www.canva.com", why: "Presentation slides" }],
  collaboration: [{ name: "GitHub", url: "https://github.com", why: "Project files and history" }],
};

function toolCategory(text: string): string | null {
  if (/\b(cod(e|ing)|program|python|react|javascript|bug|debug)\b/.test(text)) return "coding";
  if (/\b(revis(e|ion)|concept|study|learn|understand)\b/.test(text)) return "revision";
  if (/\b(research|sources?|reasoning|essay)\b/.test(text)) return "research";
  if (/\b(math|maths|graph|geometry|calculus)\b/.test(text)) return "math";
  if (/\b(slides?|presentation|poster|design)\b/.test(text)) return "slides";
  if (/\b(collaborat|share|git|team files)\b/.test(text)) return "collaboration";
  return null;
}

const HELP_ACTIONS: CommandAction[] = [
  { label: "What do I have today?", actionId: "run_command", payload: { intent: "SHOW_TODAY" } },
  { label: "Next deadline", actionId: "run_command", payload: { intent: "DEADLINE" } },
  { label: "Am I overloaded?", actionId: "run_command", payload: { intent: "SHOW_WORKLOAD" } },
  { label: "Start 25 min timer", actionId: "run_command", payload: { intent: "START_TIMER", minutes: 25 } },
];

// ---------- handlers ----------

export function handleCommand(input: string | StructuredCommand, context: CommandContext): CommandResult {
  const ws = context.workspace;
  const tz = ws.timeZone;
  const nowMs = toMs(context.now);
  const me = context.actingUserId;
  const r = (section: SectionKey, id?: string) => routeFor(context.mode, section, id);
  const parsed: ParsedCommand = typeof input === "string" ? parseCommand(input) : { intent: input.intent, text: normalise(String(input.params?.text ?? "")), raw: String(input.params?.text ?? "") };
  const params = typeof input === "string" ? {} : (input.params ?? {});
  const text = parsed.text;

  switch (parsed.intent) {
    case null:
      return result("unsupported", "I only know a fixed set of student actions, so I can't answer that. Try one of these, or ask \"what can you do\".", HELP_ACTIONS, undefined, "UNSUPPORTED");

    case "HELP":
      return result(
        "list",
        `I'm a rule-based companion. I can: ${COMMAND_REGISTRY.map((c) => `"${c.example}"`).join(", ")}.`,
        HELP_ACTIONS,
        COMMAND_REGISTRY.map((c) => c.example),
      );

    case "SHOW_TODAY": {
      const items = todayItems(ws, nowMs);
      if (!items.length) return result("info", "Nothing is scheduled for today.", [go("Open planner", r("planner"))]);
      return result("list", `Today you have ${items.length} item${items.length === 1 ? "" : "s"}: ${items.map((i) => itemLine(i, tz)).join("; ")}.`, [go("Open planner", r("planner")), go("Open calendar", r("calendar"))], items);
    }

    case "DEADLINE": {
      const next = nextDeadline(ws, nowMs);
      if (!next) return result("info", "You have no dated pending deadlines.", [go("Open planner", r("planner"))]);
      return result("info", `Your next deadline is ${itemLine(next, tz)}.`, [go("Open planner", r("planner"))], next);
    }

    case "FIND_TASK": {
      if (/^show (my )?team tasks?$/.test(text)) {
        const mine = new Set(ws.teamMembers.filter(m => m.profileId === me).map(m => m.teamId));
        const projects = new Set(ws.teams.filter(t => mine.has(t.id)).map(t => t.projectId));
        const tasks = ws.tasks.filter(t => projects.has(t.projectId) && t.status !== "done").sort((a,b)=>toMs(a.dueAt)-toMs(b.dueAt));
        return result("list", tasks.length ? tasks.length + " open team tasks. " + tasks.slice(0,4).map(t=>t.title).join(", ") : "No open team tasks.", [go("Open teams", r("teams"))]);
      }
      const q = text.replace(/^(find|search for|search|where is|look for)\s+/, "").replace(/\b(my|the|task|project|a)\b/g, " ").replace(/\s+/g, " ").trim();
      if (!q) return result("clarify", "What should I look for? Say part of the task's title.", [go("Open planner", r("planner"))]);
      const words = q.split(" ").filter((w) => w.length >= 3);
      const visibleProjects = new Set(myTeams(ws).map((t) => t.projectId));
      const matches = [
        ...ws.personalTasks.filter((t) => t.ownerId === me).map((t) => ({ title: t.title, route: r("planner"), id: t.id })),
        ...ws.tasks.filter((t) => visibleProjects.has(t.projectId)).map((t) => ({ title: t.title, route: r("team", ws.teams.find((tm) => tm.projectId === t.projectId)!.id), id: t.id })),
        ...myTeams(ws).map((t) => ({ title: t.name, route: r("team", t.id), id: t.id })),
      ].filter((m) => words.length > 0 && words.every((w) => m.title.toLowerCase().includes(w)));
      if (!matches.length) return result("info", `I couldn't find anything called "${q}" that you can open.`, [go("Open planner", r("planner"))]);
      if (matches.length === 1) return result("list", `Found "${matches[0]!.title}".`, [go("Open", matches[0]!.route)], matches);
      return result("clarify", `${matches.length} items match "${q}". Which one?`, matches.slice(0, 6).map((m) => go(m.title.slice(0, 60), m.route)), matches);
    }

    case "SHOW_EXAMS": {
      const subject = findSubject(ws, text, me);
      const exams = ws.exams.filter((e) => e.ownerId === me && e.status !== "cancelled" && (!subject || e.subjectId === subject.id));
      if (!exams.length) return result("info", subject ? `You have no ${subject.name} exam saved.` : "You have no exams saved.", [go("Open calendar", r("calendar"))]);
      const lines = exams
        .sort((a, b) => (a.dueAt ? toMs(a.dueAt) : Infinity) - (b.dueAt ? toMs(b.dueAt) : Infinity))
        .map((e) => `${e.title}: ${e.dueAt ? when(e.dueAt, tz) : "date not known yet"} (${e.verification === "confirmed" ? "teacher confirmed" : "tentative, not confirmed"}${e.status === "changed" ? ", changed" : ""})`);
      return result("list", lines.join("; ") + ".", [go("Open calendar", r("calendar"))], exams);
    }

    case "CHAPTER_PROGRESS": {
      const subject = findSubject(ws, text, me);
      const subjects = ws.subjects.filter((s) => s.ownerId === me);
      if (!subject) {
        return result("clarify", "Which subject?", subjects.slice(0, 6).map((s) => ({ label: s.name, actionId: "run_command", payload: { intent: "CHAPTER_PROGRESS", text: s.name } })));
      }
      const chapters = ws.chapters.filter((c) => c.subjectId === subject.id);
      if (!chapters.length) return result("info", `You haven't added ${subject.name} chapters yet.`, [go("Add chapters", r("planner"))]);
      const done = chapters.filter((c) => c.status === "done").length;
      const left = chapters.filter((c) => c.status !== "done");
      return result(
        "info",
        `${subject.name}: ${done} of ${chapters.length} chapters done. ${left.length ? `Left: ${left.map((c) => c.title).join(", ")}.` : "All done."}`,
        [go("Open planner", r("planner"))],
        { subjectId: subject.id, done, total: chapters.length },
      );
    }

    case "SHOW_OPPORTUNITIES": {
      const list = ws.opportunities.filter((o) => o.ownerId === me);
      if (!list.length) return result("info", "You have no saved opportunities.", [go("Open opportunities", r("opportunities"))]);
      return result(
        "list",
        list.map((o) => `${o.title} (${o.verification === "verified" ? "verified" : o.verification === "manual" ? "added by you" : "source not verified"}${o.registrationDeadline ? `, register by ${dayLabel(o.registrationDeadline, tz)}` : ""}${o.sample ? ", sample" : ""})`).join("; ") + ".",
        [go("Open opportunities", r("opportunities"))],
        list,
      );
    }

    case "SHOW_WORKLOAD": {
      const rows = memberWorkload(ws, me, context.now).filter((x) => x.metric);
      if (!rows.length) return result("info", "You are not in any team with planned work.", [go("Open teams", r("teams"))]);
      const lines = rows.map(({ teamName, metric }) => {
        const m = metric!;
        const cap = m.capacityMinutes === 0 ? "no available time" : `${m.capacityMinutes} min available`;
        return `${teamName}: ${m.assignedMinutes} min assigned, ${cap}${m.overloadMinutes > 0 ? `, over by ${m.overloadMinutes} min` : ""}`;
      });
      const over = rows.some((x) => x.metric!.overloadMinutes > 0);
      const worst = rows.find((x) => x.metric!.overloadMinutes > 0) ?? rows[0]!;
      return result(over ? "info" : "success", `${over ? "Yes. " : "No overload. "}${lines.join("; ")}.`, [go(over ? "Preview a rebalance" : "Open team", `${r("team", worst.teamId)}${over ? "?preview=1" : ""}`)], rows);
    }

    case "TEAM_WORKLOAD":
    case "PREVIEW_BALANCE": {
      const { mine, matched } = findTeams(ws, text);
      const pick = matched.length === 1 ? matched[0] : mine.length === 1 ? mine[0] : undefined;
      if (!pick) {
        if (!mine.length) return result("info", "You are not in a team yet.", [go("Open teams", r("teams"))]);
        return result("clarify", "Which team?", mine.slice(0, 6).map((t) => ({ label: t.name, actionId: "run_command", payload: { intent: parsed.intent!, text: t.name } })));
      }
      const name = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Member";
      if (parsed.intent === "TEAM_WORKLOAD") {
        const wl = teamWorkload(ws, pick.id, context.now);
        if (!wl.ok) return result("error", `I couldn't calculate ${pick.name}: ${wl.errors[0]?.message ?? "invalid data"}.`, [go("Open team", r("team", pick.id))], undefined, wl.errors[0]?.code);
        const lines = wl.value.metrics.map((m) => `${name(m.memberId)} ${m.assignedMinutes}/${m.capacityMinutes} min${m.overloadMinutes ? ` (over by ${m.overloadMinutes})` : ""}`);
        return result("info", `${pick.name}: ${lines.join(", ")}. ${wl.value.unassignedTaskIds.length} open task(s) without an owner.`, [go("Open team", r("team", pick.id)), go("Preview balance", `${r("team", pick.id)}?preview=1`)], wl.value);
      }
      const pv = teamPreview(ws, pick.id, context.now);
      if (!pv.ok) return result("error", `I couldn't preview ${pick.name}: ${pv.errors[0]?.message ?? "invalid data"}.`, [go("Open team", r("team", pick.id))], undefined, pv.errors[0]?.code);
      const p = pv.value;
      return result(
        "info",
        `Preview for ${pick.name}: ${p.changedTaskIds.length} change(s), ${p.result.assignments.length} task(s) scheduled, ${p.result.unassigned.length} unassigned. Overload goes from ${p.current.stats.overloadMinutes} to ${p.proposedStats.overloadMinutes} min. Nothing is saved until you apply it on the team page.`,
        [go("Review and apply", `${r("team", pick.id)}?preview=1`)],
        { teamId: pick.id, changed: p.changedTaskIds, unassigned: p.result.unassigned },
      );
    }

    case "ADD_TASK": {
      let rest = text.replace(/^(add|create|new|make)\s+(a\s+)?(task\s+)?(to\s+)?/, "");
      const day = dayOffset(rest, nowMs, tz);
      if (day) rest = rest.replace(day.words, " ");
      const minutes = typeof params.minutes === "number" ? params.minutes : parseMinutes(rest);
      if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) return result("error", "Enter 1 to 1440 whole minutes.", [], undefined, "OUT_OF_RANGE");
      rest = rest.replace(/\bfor (\d{1,4}) ?(minutes?|mins?|min|m|hours?|hrs?|h)\b/, " ").replace(/\b(\d{1,4}) ?(minutes?|mins?|min)\b/, " ");
      const title = capitalise(typeof params.title === "string" ? params.title : rest.replace(/\s+/g, " "));
      if (!title) return result("clarify", "What is the task called?", [go("Open planner", r("planner"))]);
      let dueAt: string | undefined;
      if (day) {
        const d = addLocalDays(getZonedParts(nowMs, tz), day.offset);
        dueAt = zonedTimeToUtc({ ...d, hour: 18, minute: 0 }, tz);
      }
      const payload = { title, ...(dueAt ? { dueAt } : {}), ...(minutes ? { durationMinutes: minutes } : {}) };
      return result(
        "confirm",
        `Add "${title}"${dueAt ? ` due ${when(dueAt, tz)}` : " with no due date"}${minutes ? `, ${formatMinutes(minutes)}` : ""} to your planner?`,
        [{ label: "Add task", actionId: "add_personal_task", payload }, go("Edit in planner", r("planner"))],
        payload,
      );
    }

    case "SET_REMINDER": {
      const clock = parseClock(text);
      if (!clock) return result("clarify", "When should I remind you? For example \"remind me at 7 pm to revise\".", []);
      const titleMatch = parsed.raw.replace(/[.!?]+$/, "").match(/\bto (.+?)(?: at \d| in \d| tomorrow| today|$)/i);
      const title = capitalise(titleMatch?.[1] ?? "Reminder").slice(0, 120);
      let remindAt: string;
      let note = "";
      if (clock.kind === "in") {
        if (clock.minutes < 1 || clock.minutes > 7 * 24 * 60) return result("error", "Reminders can be from 1 minute to 7 days ahead.", [], undefined, "OUT_OF_RANGE");
        remindAt = new Date(Math.ceil((nowMs + clock.minutes * 60_000) / 60_000) * 60_000).toISOString();
      } else {
        const day = dayOffset(text, nowMs, tz);
        const base = getZonedParts(nowMs, tz);
        let offset = day?.offset ?? 0;
        remindAt = zonedTimeToUtc({ ...addLocalDays(base, offset), hour: clock.hour, minute: clock.minute }, tz);
        if (toMs(remindAt) <= nowMs) {
          if (day) return result("error", "That time has already passed.", [], undefined, "IN_PAST");
          offset = 1;
          remindAt = zonedTimeToUtc({ ...addLocalDays(base, 1), hour: clock.hour, minute: clock.minute }, tz);
          note = " That time has passed today, so this is for tomorrow.";
        }
      }
      return result("confirm", `Remind you "${title}" on ${when(remindAt, tz)}?${note} It shows here in TANIN; no push or email is sent.`, [{ label: "Set reminder", actionId: "create_reminder", payload: { title, remindAt } }], { title, remindAt });
    }

    case "START_TIMER": {
      const minutes = typeof params.minutes === "number" ? params.minutes : parseMinutes(text);
      if (minutes === null) return result("clarify", "How long?", [25, 40, 60].map((m) => ({ label: `${m} min`, actionId: "run_command", payload: { intent: "START_TIMER", minutes: m } })));
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_TIMER_MINUTES) return result("error", `Timers can run from 1 minute to ${MAX_TIMER_MINUTES / 60} hours.`, [], undefined, "OUT_OF_RANGE");
      const running = ws.timers.find((t) => t.ownerId === me && t.kind === "timer" && (t.state === "running" || t.state === "paused"));
      const action: CommandAction = { label: running ? "Replace timer" : "Start", actionId: "start_timer", payload: { minutes } };
      if (running) return result("confirm", `A timer is already ${running.state}. Replace it with a ${minutes} minute timer?`, [action]);
      return result("success", `Starting a ${minutes} minute timer.`, [action], { autoRun: true });
    }

    case "STOP_TIMER": {
      const t = ws.timers.find((x) => x.ownerId === me && x.kind === "timer" && (x.state === "running" || x.state === "paused"));
      if (!t) return result("info", "No timer is running.", [{ label: "Start 25 min", actionId: "run_command", payload: { intent: "START_TIMER", minutes: 25 } }]);
      const wantsResume = /\bresume\b/.test(text);
      const actions: CommandAction[] =
        t.state === "running"
          ? [{ label: "Pause", actionId: "pause_timer", payload: { id: t.id } }, { label: "Stop", actionId: "stop_timer", payload: { id: t.id } }]
          : [{ label: "Resume", actionId: "resume_timer", payload: { id: t.id } }, { label: "Stop", actionId: "stop_timer", payload: { id: t.id } }];
      return result("confirm", wantsResume && t.state === "paused" ? "Resume your timer?" : `Your timer is ${t.state}. What should I do?`, actions);
    }

    case "STOPWATCH": {
      const sw = ws.timers.find((x) => x.ownerId === me && x.kind === "stopwatch" && (x.state === "running" || x.state === "paused"));
      if (sw) {
        return result("confirm", `Your stopwatch is ${sw.state}.`, [
          sw.state === "running" ? { label: "Pause", actionId: "pause_timer", payload: { id: sw.id } } : { label: "Resume", actionId: "resume_timer", payload: { id: sw.id } },
          { label: "Reset", actionId: "reset_stopwatch", payload: { id: sw.id } },
          { label: "Stop", actionId: "stop_timer", payload: { id: sw.id } },
        ]);
      }
      return result("success", "Starting a stopwatch.", [{ label: "Start", actionId: "start_stopwatch", payload: {} }], { autoRun: true });
    }

    case "SHOW_TIMETABLE": {
      const day = dayOffset(text, nowMs, tz) ?? { offset: 0 };
      const base = addLocalDays(getZonedParts(nowMs, tz), day.offset);
      const from = toMs(zonedTimeToUtc({ ...base, hour: 0, minute: 0 }, tz));
      const days = agenda(ws, from, 1);
      const items = days[0]?.items ?? [];
      const label = day.offset === 0 ? "today" : day.offset === 1 ? "tomorrow" : dayLabel(new Date(from).toISOString(), tz);
      if (!items.length) return result("info", `Nothing is on your timetable ${label}.`, [go("Open calendar", r("calendar"))]);
      return result("list", `Your timetable ${label}: ${items.map((i) => `${timeLabel(i.at, tz)} ${i.title}${i.tentative ? " (tentative)" : ""}`).join("; ")}.`, [go("Open calendar", r("calendar"))], items);
    }

    case "OPEN_SECTION": {
      if (/^show (my )?notifications?$/.test(text)) {
        const unread = ws.notifications.filter(n=>n.recipientId===me && !n.readAt).sort((a,b)=>toMs(b.createdAt)-toMs(a.createdAt));
        return result("list", unread.length ? unread.length + " unread. " + unread.slice(0,3).map(n=>n.message).join(" ") : "No unread notifications.", [go("Open notifications", r("notifications"))]);
      }
      const word = Object.keys(SECTION_WORDS).find((w) => new RegExp(`\\b${w}\\b`).test(text));
      if (word === undefined) return result("clarify", "Which section?", (["home", "planner", "teams", "calendar"] as const).map((s) => go(capitalise(s), r(s))));
      const section = SECTION_WORDS[word]!;
      return result("success", `Opening ${section === "home" ? "your desk" : section}.`, [go(`Open ${section}`, r(section))], { autoRoute: r(section) });
    }

    case "SUGGEST_TOOL": {
      const cat = toolCategory(text);
      if (!cat) return result("clarify", "Help with what?", Object.keys(TOOL_SUGGESTIONS).map((c) => ({ label: capitalise(c), actionId: "run_command", payload: { intent: "SUGGEST_TOOL", text: `help with ${c}` } })));
      const tools = TOOL_SUGGESTIONS[cat]!.filter((t) => isSafeExternalUrl(t.url));
      return result(
        "list",
        `For ${cat}, some students use: ${tools.map((t) => `${t.name} (${t.why.toLowerCase()})`).join(", ")}. These open outside TANIN; follow your school's rules on AI help.`,
        tools.map((t) => ({ label: `Open ${t.name}`, actionId: "open_external", payload: { url: t.url } })),
        tools,
      );
    }
  }
}

// ---------- executing confirmed actions ----------

export type AdapterOp =
  | { readonly op: "create"; readonly collection: CollectionKey; readonly record: Record<string, unknown> }
  | { readonly op: "update"; readonly collection: CollectionKey; readonly id: string; readonly patch: Record<string, unknown> };

/** Mutating action ids that planCommandAction accepts. Everything else is refused. */
export const MUTATING_ACTIONS = ["add_personal_task", "create_reminder", "start_timer", "start_stopwatch", "pause_timer", "resume_timer", "stop_timer", "reset_stopwatch"] as const;

/**
 * Turn a confirmed command action into adapter operations. The adapter validates each record with the same schema
 * as the UI forms, so BOPS cannot write anything the UI could not.
 */
export function planCommandAction(action: { actionId: string; payload?: Record<string, unknown> }, ws: WorkspaceSnapshot, nowMs: number, newId: string): AdapterOp[] {
  const me = ws.currentUserId;
  const p = action.payload ?? {};
  const now = new Date(nowMs).toISOString();
  const timer = (id: unknown) => {
    const t = ws.timers.find((x) => x.id === id && x.ownerId === me);
    if (!t) throw new Error("Timer not found");
    return t;
  };
  const patchOf = (t: ReturnType<typeof timer>, next: ReturnType<typeof timer>): AdapterOp => {
    const { id: _id, ...rest } = next;
    const patch: Record<string, unknown> = { ...rest };
    if (t.runningSince && !next.runningSince) patch.runningSince = undefined;
    return { op: "update", collection: "timers", id: t.id, patch };
  };
  switch (action.actionId) {
    case "add_personal_task":
      return [{ op: "create", collection: "personalTasks", record: { id: newId, ownerId: me, title: String(p.title ?? ""), ...(p.dueAt ? { dueAt: p.dueAt } : {}), ...(p.durationMinutes ? { durationMinutes: p.durationMinutes } : {}), priority: 2, status: "todo" } }];
    case "create_reminder":
      return [{ op: "create", collection: "reminders", record: { id: newId, ownerId: me, title: String(p.title ?? "Reminder"), remindAt: p.remindAt, createdAt: now } }];
    case "start_timer": {
      const ops: AdapterOp[] = ws.timers.filter((t) => t.ownerId === me && t.kind === "timer" && (t.state === "running" || t.state === "paused")).map((t) => patchOf(t, stopTimer(t, nowMs)));
      return [...ops, { op: "create", collection: "timers", record: startTimer({ id: newId, ownerId: me, minutes: Number(p.minutes), now: nowMs }) }];
    }
    case "start_stopwatch": {
      const ops: AdapterOp[] = ws.timers.filter((t) => t.ownerId === me && t.kind === "stopwatch" && (t.state === "running" || t.state === "paused")).map((t) => patchOf(t, stopTimer(t, nowMs)));
      return [...ops, { op: "create", collection: "timers", record: startStopwatch({ id: newId, ownerId: me, now: nowMs }) }];
    }
    case "pause_timer": {
      const t = timer(p.id);
      return [patchOf(t, pauseTimer(t, nowMs))];
    }
    case "resume_timer": {
      const t = timer(p.id);
      return [patchOf(t, resumeTimer(t, nowMs))];
    }
    case "stop_timer": {
      const t = timer(p.id);
      return [patchOf(t, stopTimer(t, nowMs))];
    }
    case "reset_stopwatch": {
      const t = timer(p.id);
      return [{ op: "update", collection: "timers", id: t.id, patch: { elapsedBeforePauseMs: 0, state: "paused", runningSince: undefined } }];
    }
    default:
      throw new Error(`Unknown command action ${action.actionId}`);
  }
}
