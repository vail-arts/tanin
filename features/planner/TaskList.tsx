"use client";

import { useState } from "react";
import { formatDate, formatDateTime, formatMinutes, localDayStartMs, toIso, toMs } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, localInputToIso, Select, TextInput } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { buttonClass, Empty, Notice, Panel } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";

type Filter = "today" | "week" | "upcoming" | "completed";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "upcoming", label: "Later" },
  { key: "completed", label: "Done" },
];

interface Row {
  readonly id: string;
  readonly title: string;
  readonly dueAt?: string;
  readonly minutes?: number;
  readonly subject?: string;
  readonly team?: string;
  readonly source: "personal" | "project";
  readonly done: boolean;
  readonly priority: 1 | 2 | 3;
}

export function plannerRows(ws: WorkspaceSnapshot): Row[] {
  const me = ws.currentUserId;
  const subjectName = (id?: string) => ws.subjects.find((s) => s.id === id)?.name;
  const personal: Row[] = ws.personalTasks
    .filter((t) => t.ownerId === me)
    .map((t) => {
      const subject = subjectName(t.subjectId);
      return {
        id: t.id,
        title: t.title,
        ...(t.dueAt ? { dueAt: t.dueAt } : {}),
        ...(t.durationMinutes ? { minutes: t.durationMinutes } : {}),
        ...(subject ? { subject } : {}),
        source: "personal",
        done: t.status === "done",
        priority: t.priority,
      };
    });
  const project: Row[] = ws.assignments
    .filter((a) => a.memberId === me)
    .flatMap((a) => {
      const t = ws.tasks.find((x) => x.id === a.taskId);
      if (!t) return [];
      const team = ws.teams.find((x) => x.projectId === t.projectId)?.name;
      return [{ id: t.id, title: t.title, dueAt: t.dueAt, minutes: t.durationMinutes, ...(team ? { team } : {}), source: "project" as const, done: t.status === "done", priority: t.priority }];
    });
  return [...personal, ...project];
}

function bucket(r: Row, now: number, tz: string): Filter {
  if (r.done) return "completed";
  if (!r.dueAt) return "upcoming";
  const due = toMs(r.dueAt);
  if (due < localDayStartMs(now, tz, 1)) return "today"; // overdue items stay in Today until handled
  if (due < localDayStartMs(now, tz, 7)) return "week";
  return "upcoming";
}

export function TaskList({ ws, adapter, now }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; now: number }) {
  const [filter, setFilter] = useState<Filter>("today");
  const [adding, setAdding] = useState(false);
  const { run, error, busy } = useMutation();
  const tz = ws.timeZone;
  const all = plannerRows(ws);
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, all.filter((r) => bucket(r, now, tz) === f.key).length])) as Record<Filter, number>;
  const visible = all
    .filter((r) => bucket(r, now, tz) === filter)
    .sort((a, b) => (a.dueAt ? toMs(a.dueAt) : Infinity) - (b.dueAt ? toMs(b.dueAt) : Infinity) || a.priority - b.priority);

  const toggle = (r: Row) => {
    const patch = r.done ? { status: "todo" as const, completedAt: undefined } : { status: "done" as const, completedAt: toIso(Date.now()) };
    return r.source === "personal" ? run(() => adapter.update("personalTasks", r.id, patch)) : run(() => adapter.update("tasks", r.id, patch));
  };

  // Group the week view by day so it reads like a planner page.
  const groups: { key: string; label: string; rows: Row[] }[] = [];
  for (const r of visible) {
    const key = filter === "week" && r.dueAt ? formatDate(r.dueAt, tz, { weekday: "long", day: "numeric", month: "short" }) : "";
    const g = groups.at(-1);
    if (g && g.key === key) g.rows.push(r);
    else groups.push({ key, label: key, rows: [r] });
  }

  return (
    <Panel
      title="Tasks"
      action={
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
          <Icon name={adding ? "minus" : "plus"} className="size-4" /> {adding ? "Close" : "Add task"}
        </button>
      }
    >
      {adding ? <AddTask ws={ws} adapter={adapter} onDone={() => setAdding(false)} /> : null}
      <div role="group" aria-label="Show tasks" className="mb-3 flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`min-h-9 rounded-xl border px-3 text-xs font-medium transition-colors ${filter === f.key ? "border-ink bg-ink text-surface" : "border-line text-muted hover:border-ink hover:text-ink"}`}
          >
            {f.label} <span className="font-mono opacity-70">{counts[f.key]}</span>
          </button>
        ))}
      </div>
      {error ? <Notice tone="risk">{error}</Notice> : null}
      {visible.length === 0 ? (
        <Empty>{filter === "completed" ? "Nothing ticked off yet." : filter === "today" ? "Nothing due today. A clear page." : filter === "week" ? "Nothing due in the next seven days." : "Nothing further out."}</Empty>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <div key={g.key || "all"}>
              {g.label ? <h3 className="mb-1 text-xs font-semibold text-muted">{g.label}</h3> : null}
              <ul className="divide-y divide-dashed divide-line">
                {g.rows.map((r) => {
                  const overdue = !r.done && r.dueAt !== undefined && toMs(r.dueAt) < now;
                  return (
                    <li key={`${r.source}-${r.id}`} id={`task-${r.id}`} className="flex items-start gap-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={r.done}
                        disabled={busy}
                        onChange={() => void toggle(r)}
                        aria-label={`${r.done ? "Mark not done" : "Mark done"}: ${r.title}`}
                        className="mt-0.5 size-5 shrink-0 accent-[var(--tn-text)]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className={`break-words text-sm font-medium ${r.done ? "text-muted line-through" : ""}`}>{r.title}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {[r.team ? `Team: ${r.team}` : "Personal", r.subject, r.minutes ? formatMinutes(r.minutes) : null, r.priority === 1 ? "High priority" : null].filter(Boolean).join(", ")}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {r.dueAt ? (
                          <time dateTime={r.dueAt} className={`font-mono text-xs ${overdue ? "font-semibold text-risk" : "text-muted"}`}>
                            {overdue ? "Overdue " : ""}
                            {formatDateTime(r.dueAt, tz)}
                          </time>
                        ) : (
                          <span className="text-xs text-muted">No date</span>
                        )}
                        {r.source === "personal" ? (
                          <button
                            type="button"
                            className="grid size-9 place-items-center rounded-xl text-muted hover:bg-line/40 hover:text-ink"
                            aria-label={`Delete ${r.title}`}
                            disabled={busy}
                            onClick={() => void run(() => adapter.remove("personalTasks", r.id))}
                          >
                            <Icon name="trash" className="size-4" />
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function AddTask({ ws, adapter, onDone }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [minutes, setMinutes] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [priority, setPriority] = useState<"1" | "2" | "3">("2");
  const { run, error, setError, busy } = useMutation();
  const subjects = ws.subjects.filter((s) => s.ownerId === ws.currentUserId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dueAt = due ? localInputToIso(due, ws.timeZone) : null;
    if (due && !dueAt) return setError("That date is not valid.");
    const mins = minutes ? Number(minutes) : undefined;
    if (mins !== undefined && (!Number.isInteger(mins) || mins <= 0 || mins > 1440)) return setError("Minutes must be a whole number from 1 to 1440.");
    const created = await run(() =>
      adapter.create("personalTasks", {
        id: newId("pt"),
        ownerId: ws.currentUserId,
        title: title.trim(),
        ...(dueAt ? { dueAt } : {}),
        ...(mins ? { durationMinutes: mins } : {}),
        ...(subjectId ? { subjectId } : {}),
        priority: Number(priority),
        status: "todo",
      }),
    );
    if (created) {
      setTitle("");
      setDue("");
      setMinutes("");
      onDone();
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="tn-ruled mb-4 grid gap-3 rounded-2xl border border-dashed border-ink p-3 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="What needs doing?" className="sm:col-span-2 xl:col-span-4">
        {(id) => <TextInput id={id} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required autoFocus />}
      </Field>
      <Field label="Due" hint="Optional">{(id, d) => <TextInput id={id} aria-describedby={d} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
      <Field label="Minutes" hint="Optional">{(id, d) => <TextInput id={id} aria-describedby={d} type="number" inputMode="numeric" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} />}</Field>
      <Field label="Subject">
        {(id) => (
          <Select id={id} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">None</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Priority">
        {(id) => (
          <Select id={id} value={priority} onChange={(e) => setPriority(e.target.value as "1" | "2" | "3")}>
            <option value="1">High</option>
            <option value="2">Normal</option>
            <option value="3">Low</option>
          </Select>
        )}
      </Field>
      {error ? <div className="sm:col-span-2 xl:col-span-4"><Notice tone="risk">{error}</Notice></div> : null}
      <div className="sm:col-span-2 xl:col-span-4">
        <button type="submit" className={buttonClass("primary", "sm")} disabled={busy || !title.trim()}>Add task</button>
      </div>
    </form>
  );
}
