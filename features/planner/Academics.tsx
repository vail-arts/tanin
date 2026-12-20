"use client";

import { useState } from "react";
import { formatDate, localDayStartMs, toMs, zonedTimeToUtc } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, Select, TextInput } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { buttonClass, Empty, Notice, Panel, Status } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";

const NEXT_STATUS = { todo: "in_progress", in_progress: "done", done: "todo" } as const;
const STATUS_LABEL = { todo: "Not started", in_progress: "In progress", done: "Done" } as const;

export function SubjectsPanel({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const subjects = ws.subjects.filter((s) => s.ownerId === ws.currentUserId);
  const [open, setOpen] = useState<string | null>(subjects[0]?.id ?? null);
  const [newSubject, setNewSubject] = useState("");
  const { run, error, busy } = useMutation();

  const addSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSubject.trim();
    if (!name) return;
    const id = newId("subject");
    if (await run(() => adapter.create("subjects", { id, ownerId: ws.currentUserId, name }))) {
      setNewSubject("");
      setOpen(id);
    }
  };

  return (
    <Panel title="Subjects and chapters">
      {error ? <Notice tone="risk">{error}</Notice> : null}
      {subjects.length === 0 ? <Empty>Add the subjects you study to track chapters.</Empty> : null}
      <ul className="flex flex-col divide-y divide-dashed divide-line">
        {subjects.map((s) => {
          const chapters = ws.chapters.filter((c) => c.subjectId === s.id);
          const done = chapters.filter((c) => c.status === "done").length;
          const expanded = open === s.id;
          return (
            <li key={s.id} className="py-2">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`chapters-${s.id}`}
                onClick={() => setOpen(expanded ? null : s.id)}
                className="flex min-h-10 w-full items-center justify-between gap-2 text-left"
              >
                <span className="font-medium">{s.name}</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-xs text-muted">{chapters.length ? `${done}/${chapters.length}` : "0"}</span>
                  <Icon name={expanded ? "chevronUp" : "chevronDown"} className="size-4 text-muted" />
                </span>
              </button>
              {chapters.length ? (
                <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
                  <div className="h-full bg-ink transition-[width] duration-300" style={{ width: `${(done / chapters.length) * 100}%` }} />
                </div>
              ) : null}
              {expanded ? (
                <div id={`chapters-${s.id}`} className="mt-2">
                  <ul className="flex flex-col gap-1">
                    {chapters.map((c) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void run(() => adapter.update("chapters", c.id, { status: NEXT_STATUS[c.status] }))}
                          className="flex min-h-9 flex-1 items-center gap-2 rounded-xl px-1 text-left text-sm hover:bg-line/30"
                          aria-label={`${c.title}: ${STATUS_LABEL[c.status]}. Change status`}
                        >
                          <ChapterMark status={c.status} />
                          <span className={c.status === "done" ? "text-muted line-through" : ""}>{c.title}</span>
                        </button>
                        <button
                          type="button"
                          className="grid size-9 place-items-center rounded-xl text-muted hover:text-ink"
                          aria-label={`Delete chapter ${c.title}`}
                          disabled={busy}
                          onClick={() => void run(() => adapter.remove("chapters", c.id))}
                        >
                          <Icon name="trash" className="size-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <AddChapter subjectId={s.id} adapter={adapter} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <form onSubmit={(e) => void addSubject(e)} className="mt-3 flex gap-2">
        <label htmlFor="new-subject" className="sr-only">New subject</label>
        <TextInput id="new-subject" placeholder="Add a subject" value={newSubject} maxLength={80} onChange={(e) => setNewSubject(e.target.value)} />
        <button type="submit" className={buttonClass("secondary", "sm")} disabled={busy || !newSubject.trim()}>Add</button>
      </form>
    </Panel>
  );
}

function ChapterMark({ status }: { status: "todo" | "in_progress" | "done" }) {
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden="true">
      <rect x="2.5" y="2.5" width="15" height="15" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      {status === "in_progress" ? <path d="M2.5 17.5 17.5 2.5" stroke="currentColor" strokeWidth="1.6" /> : null}
      {status === "done" ? <path d="m5.5 10.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}

function AddChapter({ subjectId, adapter }: { subjectId: string; adapter: WorkspaceAdapter }) {
  const [title, setTitle] = useState("");
  const { run, error, busy } = useMutation();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (await run(() => adapter.create("chapters", { id: newId("chapter"), subjectId, title: title.trim(), status: "todo" }))) setTitle("");
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-2 flex gap-2">
      <label htmlFor={`new-chapter-${subjectId}`} className="sr-only">New chapter</label>
      <TextInput id={`new-chapter-${subjectId}`} placeholder="Add a chapter" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
      <button type="submit" className={buttonClass("quiet", "sm")} disabled={busy || !title.trim()}>Add</button>
      {error ? <p className="text-xs text-risk">{error}</p> : null}
    </form>
  );
}

export function ExamsPanel({ ws, adapter, now }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; now: number }) {
  const [adding, setAdding] = useState(false);
  const exams = ws.exams
    .filter((e) => e.ownerId === ws.currentUserId && e.status !== "cancelled")
    .sort((a, b) => (a.dueAt ? toMs(a.dueAt) : Infinity) - (b.dueAt ? toMs(b.dueAt) : Infinity));
  const subjectName = (id: string) => ws.subjects.find((s) => s.id === id)?.name ?? (id === "classroom" ? "Classroom" : "Subject");
  const today = localDayStartMs(now, ws.timeZone);
  return (
    <Panel
      title="Exams"
      action={
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
          <Icon name={adding ? "minus" : "plus"} className="size-4" /> {adding ? "Close" : "Add exam"}
        </button>
      }
    >
      {adding ? <AddExam ws={ws} adapter={adapter} onDone={() => setAdding(false)} /> : null}
      {exams.length === 0 ? (
        <Empty>No exams yet. Add one, or wait for a teacher-confirmed date in your classroom.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {exams.map((e) => {
            const days = e.dueAt ? Math.round((localDayStartMs(toMs(e.dueAt), ws.timeZone) - today) / 86_400_000) : null;
            const past = days !== null && days < 0;
            return (
              <li key={e.id} className={`flex items-center justify-between gap-3 rounded-xl border border-line p-2.5 ${past ? "opacity-60" : ""}`}>
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{e.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span>{subjectName(e.subjectId)}</span>
                    {e.verification === "confirmed" ? <Status tone="success" icon="check">Teacher confirmed</Status> : <Status tone="warning">Tentative</Status>}
                    {e.status === "changed" ? <Status tone="warning">Date changed</Status> : null}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {days === null ? (
                    <span className="text-xs text-muted">Date not known</span>
                  ) : (
                    <>
                      <p className="font-mono text-lg leading-none">
                        {past ? "Done" : days === 0 ? "Today" : days}
                        {!past && days !== 0 ? <span className="font-sans text-xs text-muted"> {days === 1 ? "day" : "days"}</span> : null}
                      </p>
                      <p className="mt-1 text-xs text-muted">{formatDate(e.dueAt!, ws.timeZone, { weekday: "short", day: "numeric", month: "short" })}</p>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function AddExam({ ws, adapter, onDone }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; onDone: () => void }) {
  const subjects = ws.subjects.filter((s) => s.ownerId === ws.currentUserId);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const { run, error, setError, busy } = useMutation();
  if (subjects.length === 0) return <Notice>Add a subject first.</Notice>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError("Name the exam.");
    let dueAt: string | undefined;
    if (date) {
      const [y, m, d] = date.split("-").map(Number);
      if (!y || !m || !d) return setError("That date is not valid.");
      // Exams are stored at 09:00 local time; the exact hour is rarely known in advance.
      dueAt = zonedTimeToUtc({ year: y, month: m, day: d, hour: 9, minute: 0 }, ws.timeZone);
    }
    const ok = await run(() =>
      adapter.create("exams", { id: newId("exam"), ownerId: ws.currentUserId, subjectId, title: title.trim(), ...(dueAt ? { dueAt } : {}), verification: "tentative", status: "scheduled" }),
    );
    if (ok) onDone();
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="tn-ruled mb-3 grid gap-3 rounded-2xl border border-dashed border-ink p-3 sm:grid-cols-2">
      <Field label="Subject">
        {(id) => (
          <Select id={id} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Date" hint="Leave empty if not announced">{(id, d) => <TextInput id={id} aria-describedby={d} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Field label="Exam" className="sm:col-span-2">{(id) => <TextInput id={id} value={title} maxLength={160} placeholder="Unit test 2" onChange={(e) => setTitle(e.target.value)} required />}</Field>
      <p className="text-xs text-muted sm:col-span-2">Dates you add stay tentative. Only a teacher confirmation in your classroom marks them confirmed.</p>
      {error ? <div className="sm:col-span-2"><Notice tone="risk">{error}</Notice></div> : null}
      <div><button type="submit" className={buttonClass("primary", "sm")} disabled={busy}>Add exam</button></div>
    </form>
  );
}
