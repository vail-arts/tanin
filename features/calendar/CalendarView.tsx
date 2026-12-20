"use client";

import { useMemo, useState } from "react";
import { agenda, CATEGORIES, type Category, type TimelineItem } from "@/core/domain/selectors";
import { addLocalDays, formatDate, getZonedParts, type LocalDate, toMs, zonedTimeToUtc } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, Select, TextInput } from "@/features/ui/forms";
import { useNow } from "@/features/workspace/hooks";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { TimelineList } from "@/features/workspace/TimelineList";
import { buttonClass, Empty, Notice, PageHeader, Panel } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";

const LABEL: Record<Category, string> = { academic: "Academic", project: "Project", competition: "Competition", personal: "Personal" };
/** Category marks are shapes, not colours, so the calendar stays monochrome and readable without colour. */
const MARK: Record<Category, string> = { academic: "●", project: "■", competition: "▲", personal: "○" };
type View = "month" | "week" | "list";

const keyOf = (d: LocalDate) => `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
const startMs = (d: LocalDate, tz: string) => toMs(zonedTimeToUtc({ ...d, hour: 0, minute: 0 }, tz));

export function CalendarView() {
  const now = useNow();
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader title="Calendar" description="Classes, exams, projects and competitions in one place. Tentative dates are outlined and never block your time." />
      <WorkspaceGate>{(ws, adapter) => (now === null ? null : <Calendar ws={ws} adapter={adapter} now={now} />)}</WorkspaceGate>
    </div>
  );
}

function Calendar({ ws, adapter, now }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; now: number }) {
  const tz = ws.timeZone;
  const today = getZonedParts(now, tz);
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState<LocalDate>({ year: today.year, month: today.month, day: today.day });
  const [selectedDay, setSelectedDay] = useState<string>(keyOf(today));
  const [cats, setCats] = useState<readonly Category[]>(CATEGORIES);
  const [adding, setAdding] = useState(false);

  // Visible range for the current view.
  const range = useMemo(() => {
    if (view === "month") {
      const first = { year: cursor.year, month: cursor.month, day: 1 };
      const lead = (getZonedParts(startMs(first, tz) + 12 * 3_600_000, tz).weekday + 6) % 7; // Monday first
      const gridStart = addLocalDays(first, -lead);
      return { start: gridStart, days: 42 };
    }
    if (view === "week") {
      const lead = (getZonedParts(startMs(cursor, tz) + 12 * 3_600_000, tz).weekday + 6) % 7;
      return { start: addLocalDays(cursor, -lead), days: 7 };
    }
    return { start: cursor, days: 30 };
  }, [view, cursor, tz]);

  const days = agenda(ws, startMs(range.start, tz), range.days, cats);
  const byDay = new Map(days.map((d) => [d.dateKey, d.items]));
  const move = (dir: -1 | 1) => {
    if (view === "month") {
      const m = cursor.month + dir;
      setCursor({ year: cursor.year + Math.floor((m - 1) / 12), month: ((m - 1 + 12) % 12) + 1, day: 1 });
    } else setCursor(addLocalDays(cursor, dir * (view === "week" ? 7 : 30)));
  };
  const title =
    view === "month"
      ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(Date.UTC(cursor.year, cursor.month - 1, 15))
      : `${fmt(range.start)} to ${fmt(addLocalDays(range.start, range.days - 1))}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => move(-1)} aria-label="Previous">
            <Icon name="chevronLeft" className="size-4" />
          </button>
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => { setCursor({ year: today.year, month: today.month, day: today.day }); setSelectedDay(keyOf(today)); }}>
            Today
          </button>
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => move(1)} aria-label="Next">
            <Icon name="chevronRight" className="size-4" />
          </button>
          <h2 className="ml-2 text-base font-semibold" aria-live="polite">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Calendar view" className="flex rounded-xl border border-ink p-0.5">
            {(["month", "week", "list"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-8 rounded px-3 text-xs font-medium ${view === v ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>
                {v === "month" ? "Month" : v === "week" ? "Week" : "List"}
              </button>
            ))}
          </div>
          <button type="button" className={buttonClass("primary", "sm")} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            <Icon name={adding ? "minus" : "plus"} className="size-4" /> Event
          </button>
        </div>
      </div>

      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">Show categories</legend>
        {CATEGORIES.map((c) => (
          <label key={c} className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm has-[:checked]:border-ink">
            <input type="checkbox" checked={cats.includes(c)} onChange={() => setCats((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))} className="size-4 accent-[var(--tn-text)]" />
            <span aria-hidden="true" className="font-mono text-xs">{MARK[c]}</span>
            {LABEL[c]}
          </label>
        ))}
        <span className="text-xs text-muted">
          <span className="mr-1 inline-block h-3 w-5 rounded-sm border border-dashed border-ink align-middle" aria-hidden="true" /> tentative
        </span>
      </fieldset>

      {adding ? <AddEvent ws={ws} adapter={adapter} day={selectedDay} onDone={() => setAdding(false)} /> : null}

      {view === "month" ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <MonthGrid ws={ws} start={range.start} cursorMonth={cursor.month} todayKey={keyOf(today)} selected={selectedDay} onSelect={setSelectedDay} byDay={byDay} />
          <Panel title={formatDate(zonedTimeToUtc({ ...parseKey(selectedDay), hour: 12, minute: 0 }, tz), tz, { weekday: "long", month: "long" })}>
            {byDay.get(selectedDay)?.length ? <TimelineList items={byDay.get(selectedDay)!} ws={ws} /> : <Empty>Nothing on this day.</Empty>}
          </Panel>
        </div>
      ) : view === "week" ? (
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addLocalDays(range.start, i)).map((d) => {
            const k = keyOf(d);
            const items = byDay.get(k) ?? [];
            return (
              <li key={k} className={`min-w-0 rounded-2xl border bg-surface p-3 ${k === keyOf(today) ? "border-ink shadow-hard" : "border-line"}`}>
                <h3 className="mb-2 text-sm font-semibold">{fmt(d, true)}</h3>
                {items.length ? <TimelineList items={items} ws={ws} /> : <p className="text-xs text-muted">Free</p>}
              </li>
            );
          })}
        </ol>
      ) : days.length === 0 ? (
        <Empty>Nothing in these 30 days for the selected categories.</Empty>
      ) : (
        days.map((d) => (
          <Panel key={d.dateKey} title={formatDate(d.at, tz, { weekday: "long", month: "long" })}>
            <TimelineList items={d.items} ws={ws} />
          </Panel>
        ))
      )}
    </div>
  );
}

function fmt(d: LocalDate, weekday = false): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", ...(weekday ? { weekday: "short" } : {}) }).format(Date.UTC(d.year, d.month - 1, d.day));
}

function parseKey(k: string): LocalDate {
  const [year, month, day] = k.split("-").map(Number);
  return { year: year!, month: month!, day: day! };
}

function MonthGrid({
  ws,
  start,
  cursorMonth,
  todayKey,
  selected,
  onSelect,
  byDay,
}: {
  ws: WorkspaceSnapshot;
  start: LocalDate;
  cursorMonth: number;
  todayKey: string;
  selected: string;
  onSelect: (k: string) => void;
  byDay: Map<string, readonly TimelineItem[]>;
}) {
  const cells = Array.from({ length: 42 }, (_, i) => addLocalDays(start, i));
  const onKey = (e: React.KeyboardEvent, idx: number) => {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    const next = cells[Math.min(41, Math.max(0, idx + delta))]!;
    onSelect(keyOf(next));
    (e.currentTarget.parentElement?.children[Math.min(41, Math.max(0, idx + delta)) + 7] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className="rounded-2xl border border-ink bg-surface p-2 sm:p-3">
      <div role="grid" aria-label="Month" className="grid grid-cols-7 gap-px">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d} role="columnheader" className="pb-1 text-center text-xs font-medium text-muted">
            <span className="sm:hidden">{d[0]}</span>
            <span className="hidden sm:inline">{d}</span>
          </span>
        ))}
        {cells.map((d, i) => {
          const k = keyOf(d);
          const items = byDay.get(k) ?? [];
          const inMonth = d.month === cursorMonth;
          const isSel = k === selected;
          return (
            <button
              key={k}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${fmt(d, true)}${items.length ? `, ${items.length} item${items.length === 1 ? "" : "s"}` : ""}`}
              tabIndex={isSel ? 0 : -1}
              onClick={() => onSelect(k)}
              onKeyDown={(e) => onKey(e, i)}
              className={`flex min-h-12 min-w-0 flex-col items-stretch gap-0.5 rounded-xl border p-1 text-left sm:min-h-20 ${isSel ? "border-ink bg-ink/5" : "border-transparent hover:border-line"} ${inMonth ? "" : "opacity-40"}`}
            >
              <span className={`grid size-6 place-items-center self-start rounded-full font-mono text-xs ${k === todayKey ? "bg-ink text-surface" : ""}`}>{d.day}</span>
              <span className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden="true">
                {items.slice(0, 3).map((it) => <span key={`${it.kind}-${it.id}`} className="font-mono text-[10px] leading-none">{MARK[it.category]}</span>)}
              </span>
              <span className="hidden min-w-0 flex-col gap-0.5 sm:flex" aria-hidden="true">
                {items.slice(0, 2).map((it) => (
                  <span key={`${it.kind}-${it.id}`} className={`truncate rounded-sm px-1 text-[11px] leading-4 ${it.tentative ? "border border-dashed border-ink" : "bg-ink/10"} ${it.changed ? "italic" : ""}`}>
                    {MARK[it.category]} {it.title}
                  </span>
                ))}
                {items.length > 2 ? <span className="px-1 text-[11px] text-muted">+{items.length - 2} more</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 hidden text-xs text-muted md:block">Use the arrow keys to move between days.</p>
    </div>
  );
}

function AddEvent({ ws, adapter, day, onDone }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; day: string; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(day);
  const [time, setTime] = useState("10:00");
  const [category, setCategory] = useState<Category>("personal");
  const [tentative, setTentative] = useState(false);
  const { run, error, setError, busy } = useMutation();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const [hh, mm] = time.split(":").map(Number);
    const d = parseKey(date);
    if (!title.trim() || Number.isNaN(hh) || Number.isNaN(d.day)) return setError("Add a title, a day and a time.");
    const start = zonedTimeToUtc({ ...d, hour: hh!, minute: mm! }, ws.timeZone);
    const ok = await run(() =>
      adapter.create("events", { id: newId("event"), ownerId: ws.currentUserId, title: title.trim(), category, start, verification: tentative ? "tentative" : "confirmed", status: "scheduled" }),
    );
    if (ok) onDone();
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="tn-ruled grid gap-3 rounded-2xl border border-dashed border-ink bg-surface p-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label="Event" className="sm:col-span-2">{(id) => <TextInput id={id} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} required />}</Field>
      <Field label="Day">{(id) => <TextInput id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
      <Field label="Time">{(id) => <TextInput id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} required />}</Field>
      <Field label="Category">
        {(id) => (
          <Select id={id} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}
          </Select>
        )}
      </Field>
      <label className="flex min-h-10 items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="size-5" checked={tentative} onChange={(e) => setTentative(e.target.checked)} /> The date is not confirmed yet
      </label>
      {error ? <div className="sm:col-span-2 lg:col-span-5"><Notice tone="risk">{error}</Notice></div> : null}
      <div className="sm:col-span-2 lg:col-span-5"><button type="submit" className={buttonClass("primary", "sm")} disabled={busy}>Add to calendar</button></div>
    </form>
  );
}
