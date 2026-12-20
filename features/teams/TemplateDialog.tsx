"use client";

import { useState } from "react";
import { buildTemplateTasks, PROJECT_TEMPLATES, type ProjectTemplate, type TemplateRow } from "@/core/domain/templates";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Modal } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { buttonClass, Notice } from "@/features/workspace/ui";
import { errorText, knownSkills } from "./TaskDialogs";

const rowsFor = (t: ProjectTemplate): TemplateRow[] => t.steps.map((s) => ({ key: s.key, title: s.title, include: true, durationMinutes: s.minutes, skill: s.skill ?? null, minimum: 2 }));

/**
 * Start a team's task list from a template. Every suggested step is shown as an editable row: the student sets
 * the title, minutes, skill and level, or leaves a step out. Only confirmed rows become tasks.
 */
export function TemplateDialog({ open, onClose, ws, adapter, projectId, projectDueAt }: { open: boolean; onClose: () => void; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; projectId: string; projectDueAt: string }) {
  const [tpl, setTpl] = useState<ProjectTemplate>(PROJECT_TEMPLATES[0]!);
  const [rows, setRows] = useState<TemplateRow[]>(() => rowsFor(PROJECT_TEMPLATES[0]!));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const skills = knownSkills(ws);
  const nameOf = (id: string) => skills.find((s) => s.id === id)?.name;
  const pick = (t: ProjectTemplate) => (setTpl(t), setRows(rowsFor(t)));
  const edit = (i: number, patch: Partial<TemplateRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const create = async () => {
    const chosen = rows.filter((r) => r.include);
    if (chosen.length === 0) return setError("Keep at least one step.");
    if (chosen.some((r) => !r.title.trim() || !Number.isInteger(r.durationMinutes) || r.durationMinutes < 5 || r.durationMinutes > 1440 || r.durationMinutes % 5 !== 0)) return setError("Every kept step needs a title and 5 to 1440 minutes in steps of 5.");
    const stamp = newId("tpl");
    const tasks = buildTemplateTasks(tpl, rows, { projectId, projectDueAt, nowMs: Date.now(), idFor: (k) => `${stamp}-${k}` });
    setBusy(true);
    setError(null);
    for (const t of tasks) {
      const res = await adapter.create("tasks", t);
      if (!res.ok) {
        setBusy(false);
        return setError(errorText(res.error));
      }
    }
    setBusy(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Start from a template"
      footer={
        <>
          <button type="button" className={buttonClass()} onClick={onClose}>Cancel</button>
          <button type="button" className={buttonClass("primary")} onClick={() => void create()} disabled={busy}>
            Add {rows.filter((r) => r.include).length} tasks
          </button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Template" className="mb-4 grid gap-2 sm:grid-cols-3">
        {PROJECT_TEMPLATES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={tpl.id === t.id} onClick={() => pick(t)} className={`rounded-xl border p-3 text-left transition-colors ${tpl.id === t.id ? "border-ink bg-ink text-surface" : "border-line hover:border-ink"}`}>
            <span className="flex items-center gap-1.5 text-sm font-semibold"><Icon name="template" className="size-4" /> {t.name}</span>
            <span className={`mt-1 block text-xs ${tpl.id === t.id ? "opacity-80" : "text-muted"}`}>{t.description}</span>
          </button>
        ))}
      </div>
      <p className="mb-2 text-sm text-muted">Check each step. Lengths and skills are suggestions until you confirm them; deadlines are spread before the project is due and follow the order of the steps.</p>
      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => {
          const step = tpl.steps[i]!;
          const needs = step.after.map((k) => rows.find((x) => x.key === k)?.title).filter(Boolean);
          return (
            <li key={r.key} className={`grid gap-2 rounded-xl border p-2.5 sm:grid-cols-[auto_1fr_6.5rem_10rem_5.5rem] sm:items-center ${r.include ? "border-line" : "border-dashed border-line opacity-60"}`}>
              <input type="checkbox" className="size-5" aria-label={`Include ${r.title || "step"}`} checked={r.include} onChange={(e) => edit(i, { include: e.target.checked })} />
              <div className="min-w-0">
                <label className="sr-only" htmlFor={`tpl-t-${i}`}>Step title</label>
                <input id={`tpl-t-${i}`} className="min-h-10 w-full rounded-2xl border border-line bg-surface px-2.5 text-sm" value={r.title} maxLength={160} onChange={(e) => edit(i, { title: e.target.value })} />
                {needs.length ? <span className="mt-0.5 block text-xs text-muted">After: {needs.join(", ")}</span> : null}
              </div>
              <label className="flex items-center gap-1.5 text-xs">
                <span className="sr-only">Minutes for {r.title}</span>
                <input type="number" min={5} max={1440} step={5} className="min-h-10 w-20 rounded-2xl border border-line bg-surface px-2 font-mono text-sm" value={r.durationMinutes || ""} onChange={(e) => edit(i, { durationMinutes: Number(e.target.value) })} />
                min
              </label>
              <label className="text-xs">
                <span className="sr-only">Skill for {r.title}</span>
                <select className="min-h-10 w-full rounded-2xl border border-line bg-surface px-2 text-sm" value={r.skill ?? ""} onChange={(e) => edit(i, { skill: e.target.value || null })}>
                  <option value="">No skill needed</option>
                  {r.skill && !nameOf(r.skill) ? <option value={r.skill}>{r.skill} (nobody has it yet)</option> : null}
                  {skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="text-xs">
                <span className="sr-only">Minimum level for {r.title}</span>
                <select className="min-h-10 w-full rounded-2xl border border-line bg-surface px-2 text-sm" value={r.minimum} disabled={!r.skill} onChange={(e) => edit(i, { minimum: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Level {n}+</option>)}
                </select>
              </label>
            </li>
          );
        })}
      </ol>
      {error ? <div className="mt-3"><Notice tone="risk">{error}</Notice></div> : null}
    </Modal>
  );
}
