"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TOOL_SUGGESTIONS } from "@/core/commands";
import { agenda, myTeams, nextDeadline, todayItems } from "@/core/domain/selectors";
import { addLocalDays, formatDate, formatDateTime, formatMinutes, getZonedParts, zonedTimeToUtc } from "@/core/domain/time";
import type { WidgetLayout, WidgetType, WorkspaceSnapshot } from "@/core/domain/types";
import { elapsedMs, formatDuration, remainingMs } from "@/core/timers";
import { teamWorkload } from "@/core/workload/app";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Select, TextArea, TextInput } from "@/features/ui/forms";
import { scaleFor, WorkloadBars } from "@/features/teams/WorkloadBars";
import { Icon } from "@/features/workspace/Icon";
import { hrefForTarget } from "@/features/workspace/links";
import { runCommandAction, newId } from "@/features/workspace/runAction";
import { TimelineList } from "@/features/workspace/TimelineList";
import { buttonClass, Empty, Status } from "@/features/workspace/ui";
import { useMode, useRoute } from "@/features/workspace/WorkspaceProvider";

export { WIDGET_TITLES } from "./widgetMeta";

export interface WidgetProps {
  readonly ws: WorkspaceSnapshot;
  readonly adapter: WorkspaceAdapter;
  readonly now: number;
  readonly widget: WidgetLayout;
  readonly onSettings: (settings: WidgetLayout["settings"]) => void;
}

const linkCls = "text-sm font-medium underline underline-offset-4";

function TodayWidget({ ws, adapter, now }: WidgetProps) {
  const route = useRoute();
  const items = todayItems(ws, now);
  const [title, setTitle] = useState("");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tz = ws.timeZone;
    const due = zonedTimeToUtc({ ...getZonedParts(now, tz), hour: 23, minute: 0 }, tz);
    const res = await adapter.create("personalTasks", { id: newId("ptask"), ownerId: ws.currentUserId, title: title.trim(), dueAt: due, priority: 2, status: "todo" });
    if (res.ok) setTitle("");
  };
  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? <Empty>Nothing scheduled for today.</Empty> : <TimelineList items={items} ws={ws} />}
      <form onSubmit={add} className="flex gap-2">
        <label className="sr-only" htmlFor="today-quick-add">Add a task for today</label>
        <TextInput id="today-quick-add" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task for today" maxLength={160} />
        <button type="submit" className={buttonClass("secondary")} aria-label="Add task" disabled={!title.trim()}><Icon name="plus" className="size-4" /></button>
      </form>
      <Link href={route("planner")} className={linkCls}>Open planner</Link>
    </div>
  );
}

function DeadlineWidget({ ws, now }: WidgetProps) {
  const route = useRoute();
  const mode = useMode();
  const next = nextDeadline(ws, now);
  if (!next) return <Empty action={<Link href={route("planner")} className={linkCls}>Add task</Link>}>No dated deadlines.</Empty>;
  const mins = Math.max(0, Math.round((Date.parse(next.at) - now) / 60_000));
  const href = hrefForTarget(next.target, ws, mode);
  return (
    <div>
      <p className="font-mono text-3xl font-semibold tracking-tight">{mins < 60 * 24 ? formatMinutes(mins) : `${Math.floor(mins / 1440)} d ${Math.floor((mins % 1440) / 60)} h`}</p>
      <p className="mt-1 text-sm text-muted">left until</p>
      <p className="mt-2 font-medium">{href ? <Link href={href} className="underline-offset-4 hover:underline">{next.title}</Link> : next.title}</p>
      <p className="mt-0.5 font-mono text-xs text-muted">{formatDateTime(next.at, ws.timeZone)}</p>
      {next.tentative ? <div className="mt-2"><Status tone="warning">Tentative date</Status></div> : null}
    </div>
  );
}

function TeamWorkloadWidget({ ws, now, widget, onSettings }: WidgetProps) {
  const route = useRoute();
  const teams = myTeams(ws);
  const teamId = (typeof widget.settings.teamId === "string" && teams.some((t) => t.id === widget.settings.teamId) ? widget.settings.teamId : teams[0]?.id) ?? null;
  const nowIso = new Date(Math.floor(now / 60_000) * 60_000).toISOString();
  const wl = useMemo(() => (teamId ? teamWorkload(ws, teamId, nowIso) : null), [ws, teamId, nowIso]);
  if (!teamId) return <Empty action={<Link href={route("teams")} className={linkCls}>Open teams</Link>}>You are not in a team yet.</Empty>;
  const name = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Member";
  return (
    <div className="flex flex-col gap-3">
      {teams.length > 1 ? (
        <Select aria-label="Team" value={teamId} onChange={(e) => onSettings({ ...widget.settings, teamId: e.target.value })} className="min-h-9">
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      ) : <p className="text-sm font-medium">{teams[0]!.name}</p>}
      {!wl ? null : !wl.ok ? <p className="text-sm text-muted">{wl.errors[0]?.message}</p> : (
        <>
          <WorkloadBars metrics={wl.value.metrics} nameOf={name} scaleMax={scaleFor(wl.value.metrics)} label="Team workload" />
          <div className="flex flex-wrap gap-2">
            <Link href={route("team", teamId)} className={buttonClass("secondary", "sm")}>Open team</Link>
            {wl.value.overloadedMemberIds.length ? <Link href={`${route("team", teamId)}?preview=1`} className={buttonClass("primary", "sm")}>Preview balance</Link> : null}
          </div>
        </>
      )}
    </div>
  );
}

function NotesWidget({ ws, adapter, widget, onSettings }: WidgetProps) {
  const notes = ws.notes.filter((n) => n.ownerId === ws.currentUserId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const selected = notes.find((n) => n.id === widget.settings.noteId) ?? notes[0];
  const [body, setBody] = useState(selected?.body ?? "");
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    setBody(selected?.body ?? "");
    setSaved(true);
  }, [selected?.id, selected?.body]);
  const save = async () => {
    if (!selected || body === selected.body) return;
    const res = await adapter.update("notes", selected.id, { body, updatedAt: new Date().toISOString() });
    setSaved(res.ok);
  };
  const addNote = async () => {
    const id = newId("note");
    const res = await adapter.create("notes", { id, ownerId: ws.currentUserId, title: `Note ${notes.length + 1}`, body: "", updatedAt: new Date().toISOString() });
    if (res.ok) onSettings({ ...widget.settings, noteId: id });
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {notes.length > 1 ? (
          <Select aria-label="Note" value={selected?.id} onChange={(e) => onSettings({ ...widget.settings, noteId: e.target.value })} className="min-h-9">
            {notes.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
          </Select>
        ) : <p className="flex-1 text-sm font-medium">{selected?.title ?? "No notes"}</p>}
        <button type="button" className={buttonClass("secondary", "sm")} onClick={addNote} aria-label="New note"><Icon name="plus" className="size-4" /></button>
      </div>
      {selected ? (
        <>
          <label className="sr-only" htmlFor={`note-${widget.widgetId}`}>{selected.title}</label>
          <TextArea id={`note-${widget.widgetId}`} value={body} onChange={(e) => { setBody(e.target.value); setSaved(false); }} onBlur={save} rows={6} maxLength={5000} className="tn-ruled resize-y border-dashed bg-transparent py-0" />
          <p className="text-xs text-muted" aria-live="polite">{saved ? (ws.mode === "live" ? "Saved" : "Saved in this browser") : "Unsaved: click outside to save"}</p>
        </>
      ) : null}
    </div>
  );
}

function ExamsWidget({ ws, now }: WidgetProps) {
  const route = useRoute();
  const exams = ws.exams
    .filter((e) => e.ownerId === ws.currentUserId && e.status !== "cancelled" && (!e.dueAt || Date.parse(e.dueAt) > now))
    .sort((a, b) => (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity))
    .slice(0, 4);
  if (!exams.length) return <Empty action={<Link href={route("planner")} className={linkCls}>Add exam</Link>}>No upcoming exams.</Empty>;
  return (
    <ul className="flex flex-col gap-3">
      {exams.map((e) => (
        <li key={e.id} className="flex items-baseline justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-sm font-medium">{e.title}</span>
            <span className="text-xs text-muted">{e.dueAt ? formatDateTime(e.dueAt, ws.timeZone) : "Date not known yet"}{e.verification === "tentative" ? " (tentative)" : ""}</span>
          </span>
          {e.dueAt ? <span className="shrink-0 font-mono text-lg font-semibold">{Math.ceil((Date.parse(e.dueAt) - now) / 86_400_000)}<span className="ml-0.5 text-xs font-normal text-muted">d</span></span> : null}
        </li>
      ))}
    </ul>
  );
}

function ProgressWidget({ ws }: WidgetProps) {
  const route = useRoute();
  const subjects = ws.subjects.filter((s) => s.ownerId === ws.currentUserId).map((s) => {
    const ch = ws.chapters.filter((c) => c.subjectId === s.id);
    return { s, total: ch.length, done: ch.filter((c) => c.status === "done").length };
  }).filter((x) => x.total > 0);
  if (!subjects.length) return <Empty action={<Link href={route("planner")} className={linkCls}>Add chapters</Link>}>No chapters tracked yet.</Empty>;
  return (
    <ul className="flex flex-col gap-3">
      {subjects.map(({ s, total, done }) => (
        <li key={s.id}>
          <div className="flex justify-between text-sm"><span className="font-medium">{s.name}</span><span className="font-mono text-xs text-muted">{done}/{total}</span></div>
          <div className="mt-1 flex gap-0.5" role="img" aria-label={`${done} of ${total} chapters done`}>
            {Array.from({ length: total }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-[1px] ${i < done ? "bg-ink" : "border border-line"}`} />)}
          </div>
        </li>
      ))}
    </ul>
  );
}

function TimetableWidget({ ws, now }: WidgetProps) {
  const route = useRoute();
  const tz = ws.timeZone;
  const today = getZonedParts(now, tz);
  const start = Date.parse(zonedTimeToUtc({ ...today, hour: 0, minute: 0 }, tz));
  const groups = new Map(agenda(ws, start, 2).map((d) => [d.dateKey, d.items]));
  const days = [0, 1].map((offset) => {
    const d = addLocalDays(today, offset);
    const key = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    return { key, label: offset === 0 ? "Today" : "Tomorrow", items: groups.get(key) ?? [] };
  });
  return (
    <div className="flex flex-col gap-3">
      {days.map((d) => (
        <div key={d.key}>
          <p className="mb-1 text-xs font-medium text-muted">{d.label}</p>
          {d.items.length ? <TimelineList items={d.items} ws={ws} /> : <p className="text-sm text-muted">Nothing scheduled.</p>}
        </div>
      ))}
      <Link href={route("calendar")} className={linkCls}>Open calendar</Link>
    </div>
  );
}

function CalendarWidget({ ws, now }: WidgetProps) {
  const route = useRoute();
  const tz = ws.timeZone;
  const today = getZonedParts(now, tz);
  const first = { year: today.year, month: today.month, day: 1 };
  const firstWeekday = getZonedParts(Date.parse(zonedTimeToUtc({ ...first, hour: 12, minute: 0 }, tz)), tz).weekday;
  const daysInMonth = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate();
  const from = Date.parse(zonedTimeToUtc({ ...first, hour: 0, minute: 0 }, tz));
  const busy = new Set(agenda(ws, from, daysInMonth).map((d) => d.dateKey));
  const cells: (number | null)[] = [...Array.from({ length: (firstWeekday + 6) % 7 }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{new Intl.DateTimeFormat("en-GB", { timeZone: tz, month: "long", year: "numeric" }).format(now)}</p>
      <div className="grid grid-cols-7 gap-y-1 text-center font-mono text-xs">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="text-muted" aria-hidden="true">{d}</span>)}
        {cells.map((d, i) => {
          if (d === null) return <span key={i} />;
          const key = `${today.year}-${String(today.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const isToday = d === today.day;
          return (
            <span key={i} className={`relative mx-auto flex size-7 items-center justify-center rounded-full ${isToday ? "bg-ink text-surface" : ""}`} aria-label={`${d}${busy.has(key) ? ", has items" : ""}`}>
              {d}
              {busy.has(key) ? <span className={`absolute bottom-0.5 size-1 rounded-full ${isToday ? "bg-surface" : "bg-ink"}`} /> : null}
            </span>
          );
        })}
      </div>
      <Link href={route("calendar")} className={`${linkCls} mt-3 inline-block`}>Open calendar</Link>
    </div>
  );
}

export function TimerWidget({ ws, adapter }: Pick<WidgetProps, "ws" | "adapter">) {
  const [tick, setTick] = useState(() => Date.now());
  const t = ws.timers.filter((x) => x.ownerId === ws.currentUserId && (x.state === "running" || x.state === "paused")).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  useEffect(() => {
    if (t?.state !== "running") return;
    const id = window.setInterval(() => setTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [t?.state, t?.id]);
  const [minutes, setMinutes] = useState("25");
  const [error, setError] = useState<string | null>(null);
  const run = async (actionId: string, payload: Record<string, unknown> = {}) => {
    setError(null);
    if (actionId === "start_timer" && (!Number.isInteger(Number(minutes)) || Number(minutes) < 1 || Number(minutes) > 1440)) return setError("Enter 1 to 1440 whole minutes.");
    const res = await runCommandAction(adapter, ws, { actionId, payload });
    if (!res.ok) setError(res.error.message);
  };
  if (t) {
    const shown = t.kind === "timer" ? remainingMs(t, tick) ?? 0 : elapsedMs(t, tick);
    return (
      <div className="flex flex-col gap-3">
        <p className="font-mono text-4xl font-semibold tabular-nums tracking-tight" aria-live="off">{formatDuration(shown)}</p>
        <p className="text-xs text-muted">{t.kind === "timer" ? "Countdown" : "Stopwatch"}, {t.state}</p>
        <div className="flex flex-wrap gap-2">
          {t.state === "running"
            ? <button type="button" className={buttonClass("secondary", "sm")} onClick={() => run("pause_timer", { id: t.id })}><Icon name="pause" className="size-4" /> Pause</button>
            : <button type="button" className={buttonClass("primary", "sm")} onClick={() => run("resume_timer", { id: t.id })}><Icon name="play" className="size-4" /> Resume</button>}
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => run("stop_timer", { id: t.id })}><Icon name="stop" className="size-4" /> Stop</button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Minutes
          <TextInput type="number" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="w-24 font-mono" />
        </label>
        <button type="button" className={buttonClass("primary")} onClick={() => run("start_timer", { minutes: Number(minutes) })}><Icon name="play" className="size-4" /> Start</button>
        <button type="button" className={buttonClass("secondary")} onClick={() => run("start_stopwatch")}>Stopwatch</button>
      </div>
      {error ? <p className="text-xs text-risk" role="alert">{error}</p> : null}
      <p className="text-xs text-muted">Runs from saved timestamps, so it keeps time through reloads. You get an in-app alert when it ends.</p>
    </div>
  );
}

function OpportunitiesWidget({ ws, now }: WidgetProps) {
  const route = useRoute();
  const list = ws.opportunities.filter((o) => o.ownerId === ws.currentUserId).sort((a, b) => (a.registrationDeadline ?? "9").localeCompare(b.registrationDeadline ?? "9")).slice(0, 3);
  if (!list.length) return <Empty action={<Link href={route("opportunities")} className={linkCls}>Save one</Link>}>No saved opportunities.</Empty>;
  return (
    <ul className="flex flex-col gap-2.5">
      {list.map((o) => (
        <li key={o.id} className="text-sm">
          <p className="font-medium">{o.title}</p>
          <p className="text-xs text-muted">
            {o.registrationDeadline ? `Register by ${formatDate(o.registrationDeadline, ws.timeZone)}${Date.parse(o.registrationDeadline) < now ? " (closed)" : ""}` : "No deadline saved"}
            {o.verification === "unverified" ? ", source not verified" : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}

function QuickLinksWidget() {
  const route = useRoute();
  const tools = [...new Map(Object.values(TOOL_SUGGESTIONS).flat().map((t) => [t.name, t])).values()];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {(["planner", "calendar", "teams", "people"] as const).map((s) => <Link key={s} href={route(s)} className={buttonClass("secondary", "sm")}>{s[0]!.toUpperCase() + s.slice(1)}</Link>)}
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Outside tools">
        {tools.map((t) => (
          <li key={t.name}>
            <a href={t.url} target="_blank" rel="noopener noreferrer" className={buttonClass("quiet", "sm")}>
              {t.name} <Icon name="external" className="size-3.5" /><span className="sr-only">(opens a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const WIDGET_BODY: Record<WidgetType, React.ComponentType<WidgetProps>> = {
  today_plan: TodayWidget,
  nearest_deadline: DeadlineWidget,
  team_workload: TeamWorkloadWidget,
  notes: NotesWidget,
  exam_countdown: ExamsWidget,
  subject_progress: ProgressWidget,
  timetable: TimetableWidget,
  calendar: CalendarWidget,
  timer: TimerWidget,
  opportunities: OpportunitiesWidget,
  quick_links: QuickLinksWidget,
};

