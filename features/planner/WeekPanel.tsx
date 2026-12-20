"use client";

import { useState } from "react";
import { formatDate, formatTime, getZonedParts, localDayStartMs, toMs, windowMinutes, formatMinutes, zonedTimeToUtc } from "@/core/domain/time";
import { availabilityFor, commitmentsFor } from "@/core/domain/routines";
import type { Commitment, Routine, WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, Select, TextInput } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { buttonClass, Notice, Panel } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";

const KIND_LABEL: Record<Commitment["kind"], string> = {
  school: "School",
  tuition: "Tuition",
  study: "Study",
  exam: "Exam",
  personal: "Personal",
  other_project: "Other project",
};

type Entry =
  | { readonly type: "free"; readonly id: string; readonly start: string; readonly end: string; readonly routineId?: string }
  | { readonly type: "busy"; readonly id: string; readonly start: string; readonly end: string; readonly label: string; readonly kind: Commitment["kind"]; readonly blocking: boolean; readonly fixed: boolean; readonly routineId?: string };

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekdaysText = (days: readonly number[]) => {
  const set = [...days].sort();
  if (set.join() === "1,2,3,4,5") return "Weekdays";
  if (set.length === 7) return "Every day";
  if (set.join() === "0,6") return "Weekends";
  return set.map((d) => DAY_NAMES[d]).join(", ");
};

/**
 * Seven-day view of the student's own time: free windows they offer to project teams, and private commitments.
 * Commitment labels are shown only here, to their owner; planning receives bare intervals.
 */
export function WeekPanel({ ws, adapter, now }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; now: number }) {
  const [adding, setAdding] = useState(false);
  const { run, error, busy } = useMutation();
  const tz = ws.timeZone;
  const me = ws.currentUserId;
  const days = Array.from({ length: 7 }, (_, i) => ({ from: localDayStartMs(now, tz, i), to: localDayStartMs(now, tz, i + 1) }));
  const span = { from: days[0]!.from, to: days[6]!.to };
  const entries: Entry[] = [
    ...availabilityFor(ws, me, span.from, span.to).map((a) => ({ type: "free" as const, id: a.id, start: a.start, end: a.end, ...(a.routineId ? { routineId: a.routineId } : {}) })),
    ...commitmentsFor(ws, me, span.from, span.to).map((c) => ({ type: "busy" as const, id: c.id, start: c.start, end: c.end, label: c.label, kind: c.kind, blocking: c.blocking, fixed: c.sourceAnnouncementId !== undefined, ...(c.routineId ? { routineId: c.routineId } : {}) })),
  ].sort((a, b) => toMs(a.start) - toMs(b.start));
  const routines = ws.routines.filter((r) => r.ownerId === me);
  const freeThisWeek = entries
    .filter((e) => e.type === "free" && toMs(e.end) > now && toMs(e.start) < days[6]!.to)
    .reduce((s, e) => s + windowMinutes({ start: new Date(Math.max(toMs(e.start), now)).toISOString(), end: e.end }), 0);

  return (
    <Panel
      title="Your week"
      action={
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
          <Icon name={adding ? "minus" : "plus"} className="size-4" /> {adding ? "Close" : "Add time"}
        </button>
      }
    >
      <p className="mb-3 text-sm text-muted">
        <span className="font-mono text-ink">{formatMinutes(freeThisWeek)}</span> offered to teams in the next seven days. Teammates see only that you are busy, never why.
      </p>
      {adding ? <AddTime ws={ws} adapter={adapter} now={now} onDone={() => setAdding(false)} /> : null}
      {error ? <Notice tone="risk">{error}</Notice> : null}
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
        {days.map((d, i) => {
          const items = entries.filter((e) => toMs(e.start) < d.to && toMs(e.end) > d.from);
          return (
            <li key={d.from} className="min-w-0 rounded-xl border border-line p-2">
              <h3 className="mb-1.5 text-xs font-semibold">
                {i === 0 ? "Today" : formatDate(new Date(d.from).toISOString(), tz, { weekday: "short", day: "numeric", month: "short" })}
              </h3>
              {items.length === 0 ? <p className="text-xs text-muted">Nothing set</p> : null}
              <ul className="flex flex-col gap-1">
                {items.map((e) => (
                  <li
                    key={e.id}
                    className={`group flex items-start justify-between gap-1 rounded px-1.5 py-1 text-xs ${e.type === "free" ? "border border-dashed border-ink" : "bg-line/50"}`}
                  >
                    <span className="min-w-0">
                      <span className="font-mono">{formatTime(e.start, tz)}–{formatTime(e.end, tz)}</span>
                      {e.routineId ? <Icon name="repeat" className="ml-1 inline size-3 align-[-2px] text-muted" aria-label="Repeats weekly" /> : null}
                      <span className="block break-words text-muted">
                        {e.type === "free" ? "Free for projects" : `${e.label} (${KIND_LABEL[e.kind]}${e.blocking ? "" : ", flexible"})`}
                      </span>
                    </span>
                    {(e.type === "busy" && e.fixed) || e.routineId ? null : (
                      <button
                        type="button"
                        className="grid size-7 shrink-0 place-items-center rounded text-muted hover:text-ink"
                        aria-label={`Delete ${e.type === "free" ? "free time" : e.label} at ${formatTime(e.start, tz)}`}
                        disabled={busy}
                        onClick={() => void run(() => adapter.remove(e.type === "free" ? "availability" : "commitments", e.id))}
                      >
                        <Icon name="close" className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      {routines.length ? <RoutineList routines={routines} adapter={adapter} /> : null}
    </Panel>
  );
}

function RoutineList({ routines, adapter }: { routines: readonly Routine[]; adapter: WorkspaceAdapter }) {
  const { run, busy, error } = useMutation();
  return (
    <section className="mt-4" aria-labelledby="routines-h">
      <h3 id="routines-h" className="mb-2 text-sm font-semibold">Every week</h3>
      {error ? <Notice tone="risk">{error}</Notice> : null}
      <ul className="flex flex-wrap gap-2">
        {routines.map((r) => {
          const name = r.type === "free" ? "Free for projects" : r.label || KIND_LABEL[r.kind ?? "personal"];
          return (
            <li key={r.id} className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-xs ${r.type === "free" ? "border border-dashed border-ink" : "bg-line/60"}`}>
              <Icon name="repeat" className="size-3.5 text-muted" />
              <span>
                <span className="font-medium">{name}</span> <span className="text-muted">{weekdaysText(r.weekdays)}</span> <span className="font-mono">{r.start}–{r.end}</span>
              </span>
              <button type="button" className="grid size-7 place-items-center rounded-full text-muted hover:text-ink" aria-label={`Stop repeating ${name}, ${weekdaysText(r.weekdays)} ${r.start}`} disabled={busy} onClick={() => void run(() => adapter.remove("routines", r.id))}>
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AddTime({ ws, adapter, now, onDone }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; now: number; onDone: () => void }) {
  const tz = ws.timeZone;
  const today = getZonedParts(now, tz);
  const pad = (n: number) => String(n).padStart(2, "0");
  const [type, setType] = useState<"free" | Commitment["kind"]>("free");
  const [date, setDate] = useState(`${today.year}-${pad(today.month)}-${pad(today.day)}`);
  const [start, setStart] = useState("16:00");
  const [end, setEnd] = useState("18:00");
  const [label, setLabel] = useState("");
  const [blocking, setBlocking] = useState(true);
  const [repeat, setRepeat] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>(() => [new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay()]);
  const { run, error, setError, busy } = useMutation();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const [y, m, d] = date.split("-").map(Number);
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    if ([y, m, d, sh, sm, eh, em].some((n) => n === undefined || Number.isNaN(n))) return setError("Check the date and times.");
    const s = zonedTimeToUtc({ year: y!, month: m!, day: d!, hour: sh!, minute: sm! }, tz);
    const en = zonedTimeToUtc({ year: y!, month: m!, day: d!, hour: eh!, minute: em! }, tz);
    if (toMs(en) <= toMs(s)) return setError("The end time must be after the start time.");
    if (type !== "free" && !label.trim()) return setError("Add a short private label, such as Maths tuition.");
    if (repeat) {
      if (weekdays.length === 0) return setError("Pick at least one day of the week.");
      if (end <= start) return setError("A weekly block must end after it starts on the same day.");
      const routine = type === "free"
        ? { id: newId("rt"), ownerId: ws.currentUserId, type: "free", weekdays, start, end, from: date }
        : { id: newId("rt"), ownerId: ws.currentUserId, type: "busy", kind: type, label: label.trim(), weekdays, start, end, from: date };
      if (await run(() => adapter.create("routines", routine))) {
        setLabel("");
        onDone();
      }
      return;
    }
    const ok =
      type === "free"
        ? await run(() => adapter.create("availability", { id: newId("avail"), memberId: ws.currentUserId, start: s, end: en }))
        : await run(() => adapter.create("commitments", { id: newId("commit"), ownerId: ws.currentUserId, kind: type, label: label.trim(), start: s, end: en, blocking }));
    if (ok) {
      setLabel("");
      onDone();
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="tn-ruled mb-3 grid gap-3 rounded-2xl border border-dashed border-ink p-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Type">
        {(id) => (
          <Select id={id} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="free">Free time for projects</option>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>Busy: {v}</option>)}
          </Select>
        )}
      </Field>
      <Field label={repeat ? "Starting" : "Day"}>{(id) => <TextInput id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
      <Field label="From">{(id) => <TextInput id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} required />}</Field>
      <Field label="Until">{(id) => <TextInput id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />}</Field>
      {type !== "free" ? (
        <>
          <Field label="Private label" hint="Only you see this" className="sm:col-span-2">
            {(id, d) => <TextInput id={id} aria-describedby={d} value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />}
          </Field>
          <label className="flex min-h-10 items-center gap-2 self-end text-sm sm:col-span-2">
            <input type="checkbox" className="size-5" checked={blocking} onChange={(e) => setBlocking(e.target.checked)} />
            Block project work during this time
          </label>
        </>
      ) : null}
      <div className="sm:col-span-2 lg:col-span-4">
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          Repeat every week
        </label>
        {repeat ? (
          <fieldset className="mt-2">
            <legend className="mb-1.5 text-xs font-medium text-muted">On</legend>
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES.map((n, d) => (
                <button key={n} type="button" aria-pressed={weekdays.includes(d)} onClick={() => setWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d].sort()))} className={`min-h-9 min-w-11 rounded-full border px-3 text-xs ${weekdays.includes(d) ? "border-ink bg-ink text-surface" : "border-line"}`}>
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
      </div>
      {error ? <div className="sm:col-span-2 lg:col-span-4"><Notice tone="risk">{error}</Notice></div> : null}
      <div className="sm:col-span-2 lg:col-span-4">
        <button type="submit" className={buttonClass("primary", "sm")} disabled={busy}>Save</button>
      </div>
    </form>
  );
}
