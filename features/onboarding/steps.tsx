"use client";

import { useState } from "react";
import type { Commitment } from "@/core/domain/types";
import type { OnboardingAnswers, WeeklyBlock } from "@/data/local/seed";
import { Icon } from "@/features/workspace/Icon";
import { WhatIf } from "./WhatIf";
import { checkEntry, todayIn } from "./validate";

type Errors = Record<string, string>;

export function FieldError({ id, msg }: { id: string; msg?: string | null }) {
  return msg ? <p id={id} className="tn-fade-up mt-1.5 text-xs text-[#b3261e]">{msg}</p> : null;
}
const bad = (msg?: string | null) => (msg ? "border-[#b3261e] focus:border-[#b3261e]" : "");

export type Draft = {
  -readonly [K in keyof OnboardingAnswers]: OnboardingAnswers[K];
} & {
  /** The student chose to add free project time later (nothing is assumed for them). */
  freeTimeLater?: boolean;
};

export const SUBJECT_SUGGESTIONS = ["Physics", "Chemistry", "Mathematics", "Biology", "Computer Science", "English", "Economics", "Accountancy", "Business Studies", "Physical Education", "History", "Political Science", "Geography", "Psychology"];
export const SKILL_SUGGESTIONS = ["Python", "Frontend", "Backend", "UI design", "Research", "Writing", "Presentation", "Electronics", "Data analysis", "Video editing", "Management", "Public speaking"];
export const INTEREST_SUGGESTIONS = ["Robotics", "Hackathons", "Olympiads", "Debate", "Design", "Music", "Sports", "Startups", "Space", "Biology research"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const KIND_LABEL: Record<Commitment["kind"], string> = { school: "School", tuition: "Tuition", study: "Self-study", exam: "Exam", personal: "Personal", other_project: "Other project" };

const input = "min-h-11 w-full rounded-xl border border-[#cfd2d6] bg-white px-3 text-base text-[#101010] placeholder:text-[#8e949e] focus:border-[#101010] sm:text-sm";
const label = "mb-1 block text-sm font-medium";

export function Chips({ options, selected, onToggle, label: groupLabel }: { options: readonly string[]; selected: readonly string[]; onToggle: (v: string) => void; label: string }) {
  return (
    <div role="group" aria-label={groupLabel} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <button key={o} type="button" aria-pressed={on} onClick={() => onToggle(o)} className={`inline-flex min-h-10 items-center gap-1 rounded-full border px-3.5 text-sm transition-colors ${on ? "border-[#101010] bg-[#101010] text-white" : "border-[#cfd2d6] bg-white hover:border-[#101010]"}`}>
            {on ? <Icon name="check" className="size-3.5" /> : null}
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function AddOwn({ placeholder, onAdd, id, existing, what }: { placeholder: string; onAdd: (v: string) => void; id: string; existing: readonly string[]; what: string }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    const e = checkEntry(v, existing, what);
    setErr(e);
    if (e) return;
    onAdd(v.trim());
    setV("");
  };
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">{placeholder}</label>
        <input id={id} className={`${input} ${bad(err)}`} placeholder={placeholder} value={v} maxLength={60} aria-invalid={err ? true : undefined} aria-describedby={err ? `${id}-err` : undefined} onChange={(e) => (setV(e.target.value), err && setErr(null))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
        <button type="button" onClick={add} className="min-h-11 shrink-0 rounded-xl border border-[#101010] px-4 text-sm font-medium transition-transform active:scale-95">Add</button>
      </div>
      <FieldError id={`${id}-err`} msg={err} />
    </div>
  );
}

const toggle = (list: readonly string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// ---------------------------------------------------------------- 1. about you

export function StepAbout({ d, set, errors = {}, assigned = false }: { d: Draft; set: (p: Partial<Draft>) => void; errors?: Errors; assigned?: boolean }) {
  const zones = [...new Set([d.timeZone, "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "UTC"])];
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor="ob-name" className={label}>What should we call you?</label>
        <input id="ob-name" className={`${input} ${bad(errors.name)}`} value={d.displayName} maxLength={60} autoComplete="given-name" aria-invalid={errors.name ? true : undefined} aria-describedby={errors.name ? "ob-name-err" : "ob-name-hint"} onChange={(e) => set({ displayName: e.target.value })} autoFocus />
        {errors.name ? <FieldError id="ob-name-err" msg={errors.name} /> : <p id="ob-name-hint" className="mt-1.5 text-xs text-[#6b6f76]">Your first name or a nickname, 2 to 40 letters.</p>}
      </div>
      <fieldset disabled={assigned}>
        <legend className={label}>Class</legend>
        <p className="mb-2 text-sm text-[#4a4d52]">{assigned ? "Your class details come from your invitation." : "Class and section are personal details. They do not verify your school or connect you to other students."}</p>
        <div className="flex gap-2">
          {([11, 12] as const).map((c) => (
            <button key={c} type="button" aria-pressed={d.classLevel === c} onClick={() => set({ classLevel: d.classLevel === c ? undefined : c })} className={`min-h-11 flex-1 rounded-xl border text-sm font-medium transition-colors active:scale-95 ${d.classLevel === c ? "border-[#101010] bg-[#101010] text-white" : "border-[#cfd2d6] bg-white"}`}>
              Class {c}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="ob-stream" className={label}>Stream <span className="font-normal text-[#6b6f76]">(optional)</span></label>
        <select disabled={assigned} id="ob-stream" className={input} value={d.stream ?? ""} onChange={(e) => set({ stream: e.target.value || undefined })}>
          <option value="">Not set</option>
          {["Science", "Science (PCM)", "Science (PCB)", "Commerce", "Humanities", "Vocational", ...(d.stream && !["Science", "Science (PCM)", "Science (PCB)", "Commerce", "Humanities", "Vocational"].includes(d.stream) ? [d.stream] : [])].map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="ob-section" className={label}>Section <span className="font-normal text-[#6b6f76]">(optional)</span></label>
        <input readOnly={assigned} id="ob-section" className={`${input} ${bad(errors.section)}`} value={d.section ?? ""} maxLength={12} placeholder="A" aria-invalid={errors.section ? true : undefined} aria-describedby={errors.section ? "ob-section-err" : undefined} onChange={(e) => set({ section: e.target.value })} />
        <FieldError id="ob-section-err" msg={errors.section} />
      </div>
      <div>
        <label htmlFor="ob-tz" className={label}>Time zone</label>
        <select id="ob-tz" className={input} value={d.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
          {zones.map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className={label}>Age <span className="font-normal text-[#6b6f76]">(optional, private, only used to keep defaults age-appropriate)</span></legend>
        <div className="flex flex-wrap gap-2">
          {([["under_16", "Under 16"], ["16_17", "16 to 17"], ["18_plus", "18 or over"]] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={d.ageBand === v} onClick={() => set({ ageBand: d.ageBand === v ? undefined : v })} className={`min-h-10 rounded-full border px-4 text-sm ${d.ageBand === v ? "border-[#101010] bg-[#101010] text-white" : "border-[#cfd2d6] bg-white"}`}>
              {l}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------- 2. subjects

export function StepSubjects({ d, set, errors = {} }: { d: Draft; set: (p: Partial<Draft>) => void; errors?: Errors }) {
  const options = [...new Set([...SUBJECT_SUGGESTIONS, ...d.subjects])];
  const [chapterFor, setChapterFor] = useState(d.subjects[0] ?? "");
  const [chapter, setChapter] = useState("");
  const [chErr, setChErr] = useState<string | null>(null);
  const addChapter = () => {
    if (!chapterFor) return;
    const e = checkEntry(chapter, d.chapters.filter((c) => c.subject === chapterFor).map((c) => c.title), "chapter", 80);
    setChErr(e);
    if (e) return;
    set({ chapters: [...d.chapters, { subject: chapterFor, title: chapter.trim(), done: false }] });
    setChapter("");
  };
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className={label}>Subjects you study</p>
        <Chips label="Subjects" options={options} selected={d.subjects} onToggle={(v) => set({ subjects: toggle(d.subjects, v), chapters: d.chapters.filter((c) => c.subject !== v || !d.subjects.includes(v)) })} />
        <AddOwn id="ob-subject" what="subject" existing={options} placeholder="Another subject" onAdd={(v) => set({ subjects: [...d.subjects, v] })} />
        <FieldError id="ob-subjects-err" msg={errors.subjects} />
      </div>
      {d.subjects.length ? (
        <div>
          <p className={label}>Chapters to track <span className="font-normal text-[#6b6f76]">(optional, you can add more later)</span></p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="ob-ch-subj" className="sr-only">Subject</label>
            <select id="ob-ch-subj" className={`${input} sm:max-w-48`} value={chapterFor} onChange={(e) => setChapterFor(e.target.value)}>
              {!d.subjects.includes(chapterFor) ? <option value="">Pick a subject</option> : null}
              {d.subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label htmlFor="ob-ch" className="sr-only">Chapter</label>
            <input id="ob-ch" className={`${input} ${bad(chErr)}`} placeholder="Chapter name" value={chapter} maxLength={100} aria-invalid={chErr ? true : undefined} aria-describedby={chErr ? "ob-ch-err" : undefined} onChange={(e) => (setChapter(e.target.value), chErr && setChErr(null))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addChapter())} />
            <button type="button" onClick={addChapter} disabled={!d.subjects.includes(chapterFor)} className="min-h-11 shrink-0 rounded-xl border border-[#101010] px-4 text-sm font-medium transition-transform active:scale-95 disabled:opacity-40">Add</button>
          </div>
          <FieldError id="ob-ch-err" msg={chErr} />
          {d.chapters.length ? (
            <ul className="mt-3 flex flex-col gap-1">
              {d.chapters.map((c, i) => (
                <li key={`${c.subject}-${c.title}-${i}`} className="flex items-center gap-2 text-sm">
                  <label className="flex min-h-10 flex-1 items-center gap-2">
                    <input type="checkbox" className="size-5" checked={c.done} onChange={() => set({ chapters: d.chapters.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} />
                    <span className="text-[#6b6f76]">{c.subject}:</span> {c.title}
                    {c.done ? <span className="text-xs text-[#6b6f76]">(finished)</span> : null}
                  </label>
                  <button type="button" aria-label={`Remove ${c.title}`} className="grid size-9 place-items-center" onClick={() => set({ chapters: d.chapters.filter((_, j) => j !== i) })}>
                    <Icon name="close" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- 3. skills and interests

export function StepSkills({ d, set, errors = {} }: { d: Draft; set: (p: Partial<Draft>) => void; errors?: Errors }) {
  const names = d.skills.map((s) => s.name);
  const options = [...new Set([...SKILL_SUGGESTIONS, ...names])];
  const interests = [...new Set([...INTEREST_SUGGESTIONS, ...d.interests])];
  const toggleSkill = (v: string) => set({ skills: names.includes(v) ? d.skills.filter((s) => s.name !== v) : [...d.skills, { name: v, level: 3 }] });
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className={label}>Skills you can bring to a team</p>
        <Chips label="Skills" options={options} selected={names} onToggle={toggleSkill} />
        <AddOwn id="ob-skill" what="skill" existing={options} placeholder="Another skill" onAdd={(v) => set({ skills: [...d.skills, { name: v, level: 3 }] })} />
      </div>
      {d.skills.length ? (
        <div>
          <p className={label}>How confident are you? <span className="font-normal text-[#6b6f76]">1 is just starting, 5 is you could teach it</span></p>
          <ul className="flex flex-col gap-1">
            {d.skills.map((s, i) => (
              <li key={s.name} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">{s.name}</span>
                <span role="radiogroup" aria-label={`${s.name} level`} className="flex">
                  {([1, 2, 3, 4, 5] as const).map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={s.level === n} aria-label={`Level ${n}`} onClick={() => set({ skills: d.skills.map((x, j) => (j === i ? { ...x, level: n } : x)) })} className="grid size-10 place-items-center">
                      <span className={`size-4 rounded-full border-2 border-[#101010] ${n <= s.level ? "bg-[#101010]" : ""}`} />
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <p className={label}>Interests <span className="font-normal text-[#6b6f76]">(optional)</span></p>
        <Chips label="Interests" options={interests} selected={d.interests} onToggle={(v) => set({ interests: toggle(d.interests, v) })} />
        <AddOwn id="ob-interest" what="interest" existing={interests} placeholder="Another interest" onAdd={(v) => set({ interests: [...d.interests, v] })} />
      </div>
      <div>
        <label htmlFor="ob-goals" className={label}>A goal for this term <span className="font-normal text-[#6b6f76]">(optional, private to you)</span></label>
        <textarea id="ob-goals" className={`${input} min-h-20 py-2`} maxLength={500} value={d.goals ?? ""} aria-describedby="ob-goals-count" onChange={(e) => set({ goals: e.target.value })} />
        <p id="ob-goals-count" className="mt-1 text-right font-mono text-xs text-[#6b6f76]">{(d.goals ?? "").length} / 500</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 4. time

function WeekdayPicker({ value, onChange, name }: { value: readonly number[]; onChange: (v: number[]) => void; name: string }) {
  return (
    <div role="group" aria-label={`${name} days`} className="flex flex-wrap gap-1">
      {DAYS.map((d, i) => {
        const on = value.includes(i);
        return (
          <button key={d} type="button" aria-pressed={on} aria-label={d} onClick={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort())} className={`grid size-10 place-items-center rounded-xl border text-xs font-medium ${on ? "border-[#101010] bg-[#101010] text-white" : "border-[#cfd2d6] bg-white"}`}>
            {d.slice(0, 2)}
          </button>
        );
      })}
    </div>
  );
}

function BlockRow({ b, onChange, onRemove, name, children, error }: { b: WeeklyBlock; onChange: (b: WeeklyBlock) => void; onRemove: () => void; name: string; children?: React.ReactNode; error?: string }) {
  const wrong = b.end <= b.start;
  return (
    <li className={`flex flex-col gap-2 rounded-2xl border border-dashed bg-white p-3 ${error ? "border-[#b3261e]" : "border-[#101010]"}`} aria-invalid={error ? true : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <button type="button" aria-label={`Remove ${name}`} onClick={onRemove} className="ml-auto grid size-9 place-items-center rounded-xl hover:bg-[#f0f0f0]"><Icon name="trash" className="size-4" /></button>
      </div>
      <WeekdayPicker name={name} value={b.weekdays} onChange={(weekdays) => onChange({ ...b, weekdays })} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">From <input type="time" className={`${input} w-32 font-mono`} value={b.start} onChange={(e) => onChange({ ...b, start: e.target.value })} /></label>
        <label className="flex items-center gap-2">until <input type="time" className={`${input} w-32 font-mono`} value={b.end} onChange={(e) => onChange({ ...b, end: e.target.value })} /></label>
        {wrong && !error ? <span className="text-xs text-[#b3261e]">End must be after start</span> : null}
      </div>
      {error ? <p className="tn-fade-up text-xs text-[#b3261e]">{error}</p> : null}
    </li>
  );
}

export function StepTime({ d, set, errors = {} }: { d: Draft; set: (p: Partial<Draft>) => void; errors?: Errors }) {
  const schoolIdx = d.commitments.findIndex((c) => c.kind === "school");
  const others = d.commitments.map((c, i) => ({ c, i })).filter(({ c }) => c.kind !== "school");
  const update = (i: number, patch: Partial<Draft["commitments"][number]>) => set({ commitments: d.commitments.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const remove = (i: number) => set({ commitments: d.commitments.filter((_, j) => j !== i) });
  const addBusy = (kind: Commitment["kind"], label: string, b: WeeklyBlock) => set({ commitments: [...d.commitments, { kind, label, ...b }] });
  const quick = "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#101010] px-3.5 text-sm font-medium hover:bg-[#101010] hover:text-white";
  return (
    <div className="flex flex-col gap-7">
      <section>
        <h3 className="text-sm font-semibold">School hours</h3>
        <p className="mb-2 text-sm text-[#6b6f76]">Your school days and times. Teammates only ever see “busy”.</p>
        {schoolIdx >= 0 ? (
          <ul className="flex flex-col gap-2">
            <BlockRow name="School" error={errors[`commit-${schoolIdx}`]} b={d.commitments[schoolIdx]!} onChange={(b) => update(schoolIdx, b)} onRemove={() => remove(schoolIdx)}>
              <span className="text-sm font-medium">School</span>
            </BlockRow>
          </ul>
        ) : (
          <button type="button" className={quick} onClick={() => addBusy("school", "School", { weekdays: [1, 2, 3, 4, 5], start: "08:00", end: "14:00" })}>
            <Icon name="plus" className="size-4" /> Add school hours
          </button>
        )}
      </section>
      <section>
        <h3 className="text-sm font-semibold">Tuition, coaching and other regular commitments</h3>
        <p className="mb-2 text-sm text-[#6b6f76]">Anything that repeats each week. Labels stay private.</p>
        <ul className="flex flex-col gap-2">
          {others.map(({ c, i }) => (
            <BlockRow key={i} error={errors[`commit-${i}`]} name={c.label || KIND_LABEL[c.kind]} b={c} onChange={(b) => update(i, b)} onRemove={() => remove(i)}>
              <label className="sr-only" htmlFor={`cm-kind-${i}`}>Type</label>
              <select id={`cm-kind-${i}`} className={`${input} w-auto`} value={c.kind} onChange={(e) => update(i, { kind: e.target.value as Commitment["kind"] })}>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <label className="sr-only" htmlFor={`cm-label-${i}`}>Private label</label>
              <input id={`cm-label-${i}`} className={`${input} w-auto flex-1`} placeholder="Private label" maxLength={120} value={c.label} onChange={(e) => update(i, { label: e.target.value })} />
            </BlockRow>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={quick} onClick={() => addBusy("tuition", "Tuition", { weekdays: [2, 4], start: "17:00", end: "18:30" })}><Icon name="plus" className="size-4" /> Tuition</button>
          <button type="button" className={quick} onClick={() => addBusy("tuition", "Coaching", { weekdays: [6], start: "09:00", end: "12:00" })}><Icon name="plus" className="size-4" /> Coaching</button>
          <button type="button" className={quick} onClick={() => addBusy("personal", "Sports practice", { weekdays: [1, 3], start: "16:00", end: "17:00" })}><Icon name="plus" className="size-4" /> Sports or practice</button>
          <button type="button" className={quick} onClick={() => addBusy("personal", "", { weekdays: [0], start: "10:00", end: "11:00" })}><Icon name="plus" className="size-4" /> Something else</button>
        </div>
      </section>
      <section>
        <h3 className="text-sm font-semibold">When can you work on projects?</h3>
        <p className="mb-2 text-sm text-[#6b6f76]">The workload planner only gives you team tasks inside these windows. Nothing is assumed: add your own.</p>
        <ul className="flex flex-col gap-2">
          {d.freeTime.map((b, i) => (
            <BlockRow key={i} error={errors[`free-${i}`]} name="Free time" b={b} onChange={(nb) => set({ freeTime: d.freeTime.map((x, j) => (j === i ? nb : x)) })} onRemove={() => set({ freeTime: d.freeTime.filter((_, j) => j !== i) })}>
              <span className="text-sm font-medium">Free for projects</span>
            </BlockRow>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className={quick} onClick={() => set({ freeTime: [...d.freeTime, { weekdays: [1, 2, 3, 4, 5], start: "18:00", end: "20:00" }], freeTimeLater: false })}><Icon name="plus" className="size-4" /> Weekday evenings</button>
          <button type="button" className={quick} onClick={() => set({ freeTime: [...d.freeTime, { weekdays: [0, 6], start: "10:00", end: "13:00" }], freeTimeLater: false })}><Icon name="plus" className="size-4" /> Weekend time</button>
          <button type="button" className={quick} onClick={() => set({ freeTime: [...d.freeTime, { weekdays: [6], start: "15:00", end: "17:00" }], freeTimeLater: false })}><Icon name="plus" className="size-4" /> Other</button>
        </div>
        {d.freeTime.length === 0 ? (
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[#101010]" checked={Boolean(d.freeTimeLater)} onChange={(e) => set({ freeTimeLater: e.target.checked })} />
            <span>I&apos;ll add this later <span className="block text-xs text-[#6b6f76]">Until then, teams can&apos;t plan any work for you.</span></span>
          </label>
        ) : null}
      </section>
      <section>
        <h3 className="text-sm font-semibold">Exams coming up <span className="font-normal text-[#6b6f76]">(optional)</span></h3>
        <p className="mb-2 text-sm text-[#6b6f76]">Dates you add are kept as tentative until a teacher confirms them.</p>
        <ul className="flex flex-col gap-2">
          {d.exams.map((e, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`ex-s-${i}`}>Subject</label>
              <select id={`ex-s-${i}`} className={`${input} w-auto`} value={e.subject} onChange={(ev) => set({ exams: d.exams.map((x, j) => (j === i ? { ...x, subject: ev.target.value } : x)) })}>
                {!d.subjects.includes(e.subject) && <option value={e.subject}>Choose another subject</option>}
                {d.subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <label className="sr-only" htmlFor={`ex-t-${i}`}>Exam</label>
              <input id={`ex-t-${i}`} className={`${input} w-auto flex-1 ${bad(errors[`exam-${i}`])}`} aria-invalid={errors[`exam-${i}`] ? true : undefined} aria-describedby={errors[`exam-${i}`] ? `ex-err-${i}` : undefined} placeholder="Unit test" maxLength={100} value={e.title} onChange={(ev) => set({ exams: d.exams.map((x, j) => (j === i ? { ...x, title: ev.target.value } : x)) })} />
              <label className="sr-only" htmlFor={`ex-d-${i}`}>Date</label>
              <input id={`ex-d-${i}`} type="date" className={`${input} w-auto`} min={todayIn(d.timeZone)} value={e.date ?? ""} onChange={(ev) => set({ exams: d.exams.map((x, j) => (j === i ? { ...x, ...(ev.target.value ? { date: ev.target.value } : { date: undefined }) } : x)) })} />
              <button type="button" aria-label="Remove exam" onClick={() => set({ exams: d.exams.filter((_, j) => j !== i) })} className="grid size-9 place-items-center"><Icon name="close" className="size-4" /></button>
              {errors[`exam-${i}`] ? <p id={`ex-err-${i}`} className="tn-fade-up basis-full text-xs text-[#b3261e]">{errors[`exam-${i}`]}</p> : null}
            </li>
          ))}
        </ul>
        {d.subjects.length ? (
          <button type="button" onClick={() => set({ exams: [...d.exams, { subject: d.subjects[0]!, title: "" }] })} className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#101010] px-3 text-sm font-medium">
            <Icon name="plus" className="size-4" /> Add an exam
          </button>
        ) : (
          <p className="text-sm text-[#6b6f76]">Pick your subjects first to add exams.</p>
        )}
      </section>
    </div>
  );
}

export function StepReview({ d }: { d: Draft }) {
  const fmt = (b: WeeklyBlock) => `${b.weekdays.map((w) => DAYS[w]).join(", ") || "No days"}, ${b.start} to ${b.end}`;
  const rows: [string, string][] = [
    ["Name", d.displayName || "Not set"],
    ["Class", [d.classLevel ? `Class ${d.classLevel}` : null, d.stream, d.section ? `Section ${d.section}` : null].filter(Boolean).join(", ") || "Not set"],
    ["Subjects", d.subjects.join(", ") || "None yet"],
    ["Chapters", d.chapters.length ? `${d.chapters.length} to track` : "None yet"],
    ["Skills", d.skills.map((s) => `${s.name} ${s.level}/5`).join(", ") || "None yet"],
    ["Interests", d.interests.join(", ") || "None"],
    ["Busy", d.commitments.map((c) => `${c.label || KIND_LABEL[c.kind]} (${fmt(c)})`).join("; ") || "Nothing set"],
    ["Free for projects", d.freeTime.map(fmt).join("; ") || "Nothing set"],
    ["Exams", d.exams.filter((e) => e.title.trim()).map((e) => `${e.subject}: ${e.title}${e.date ? ` on ${e.date}` : ""}`).join("; ") || "None"],
  ];
  return (
    <div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-[#6b6f76]">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <WhatIf />
      <p className="mt-6 rounded-2xl border border-dashed border-[#101010] p-3 text-sm">
        Signed-in workspaces sync across devices. Local workspaces stay in this browser. You can download a copy in Settings.
      </p>
    </div>
  );
}
