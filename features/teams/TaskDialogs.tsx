"use client";

import { availabilityFor } from "@/core/domain/routines";
import { useState } from "react";
import type { Task, WorkspaceSnapshot } from "@/core/domain/types";
import type { AdapterError, WorkspaceAdapter } from "@/data/adapter";
import { Field, isoToLocalInput, localInputToIso, Modal, Select, TextInput } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Notice } from "@/features/workspace/ui";

export function errorText(e: AdapterError): string {
  const detail = e.details?.[0]?.message;
  return detail && e.code === "VALIDATION" ? `${e.message} ${detail}` : e.message;
}

/** Would `taskId` depending on `deps` create a cycle? */
function makesCycle(tasks: readonly Task[], taskId: string, deps: readonly string[]): boolean {
  const graph = new Map(tasks.map((t) => [t.id, t.id === taskId ? deps : t.dependencyIds]));
  const stack = [...deps];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(graph.get(id) ?? []));
  }
  return false;
}

export function knownSkills(ws: WorkspaceSnapshot): { id: string; name: string }[] {
  const map = new Map<string, string>();
  for (const p of ws.profiles) for (const s of p.skills) if (!map.has(s.id)) map.set(s.id, s.name);
  for (const t of ws.tasks) for (const r of t.requiredSkills) if (!map.has(r.skillId)) map.set(r.skillId, r.skillId);
  return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function TaskEditor({ open, onClose, ws, adapter, projectId, task }: { open: boolean; onClose: () => void; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; projectId: string; task: Task | null }) {
  const tz = ws.timeZone;
  const team = ws.teams.find((t) => t.projectId === projectId);
  const others = ws.tasks.filter((t) => t.projectId === projectId && t.id !== task?.id);
  const skills = knownSkills(ws);
  const [title, setTitle] = useState(task?.title ?? "");
  const [duration, setDuration] = useState(String(task?.durationMinutes ?? 60));
  const [due, setDue] = useState(isoToLocalInput(task?.dueAt ?? team?.dueAt, tz));
  const [priority, setPriority] = useState(String(task?.priority ?? 2));
  const [status, setStatus] = useState<Task["status"]>(task?.status ?? "todo");
  const [reqs, setReqs] = useState(task?.requiredSkills.map((r) => ({ ...r })) ?? []);
  const [deps, setDeps] = useState<string[]>(task?.dependencyIds ? [...task.dependencyIds] : []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const dueAt = localInputToIso(due, tz);
    const minutes = Number(duration);
    if (!title.trim()) return setError("Give the task a title.");
    if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 10080) return setError("Duration must be a whole number of minutes from 1 to 10080.");
    if (!dueAt) return setError("Choose a due date and time.");
    if (status !== "done" && dueAt !== task?.dueAt && Date.parse(dueAt) <= Date.now()) return setError("Choose a future deadline for open work.");
    if (reqs.some(r => !r.skillId) || new Set(reqs.map(r => r.skillId)).size !== reqs.length) return setError("Choose a different skill for each requirement or remove the empty row.");
    const id = task?.id ?? `task-${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}-${Date.now().toString(36)}`;
    if (makesCycle(ws.tasks, id, deps)) return setError("These dependencies would make a loop. A task cannot wait for itself.");
    const record = {
      projectId,
      title: title.trim(),
      durationMinutes: minutes,
      dueAt,
      priority: Number(priority) as 1 | 2 | 3,
      requiredSkills: reqs.filter((r) => r.skillId),
      dependencyIds: deps,
      status,
      ...(status === "done" ? { completedAt: task?.completedAt ?? new Date().toISOString() } : { completedAt: undefined }),
    };
    setBusy(true);
    const res = task ? await adapter.update("tasks", task.id, record) : await adapter.create("tasks", { id, ...record });
    setBusy(false);
    if (!res.ok) return setError(errorText(res.error));
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? "Edit task" : "Add task"}
      size="lg"
      footer={
        <>
          <button type="button" className={buttonClass()} onClick={onClose}>Cancel</button>
          <button type="button" className={buttonClass("primary")} onClick={save} disabled={busy}>{task ? "Save task" : "Add task"}</button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">{(id) => <TextInput id={id} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} autoFocus />}</Field>
        <Field label="Duration (minutes)" hint="One block of work. Tasks are not split.">{(id, d) => <TextInput id={id} aria-describedby={d} type="number" min={1} max={10080} step={1} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />}</Field>
        <Field label="Due">{(id) => <TextInput id={id} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
        <Field label="Priority">
          {(id) => (
            <Select id={id} value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="3">High</option>
              <option value="2">Normal</option>
              <option value="1">Low</option>
            </Select>
          )}
        </Field>
        <Field label="Status">
          {(id) => (
            <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as Task["status"])}>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">Done</option>
            </Select>
          )}
        </Field>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium">Required skills</legend>
        <p className="text-xs text-muted">Only members at or above the level can take it.</p>
        <ul className="mt-2 flex flex-col gap-2">
          {reqs.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <Select aria-label="Skill" value={r.skillId} onChange={(e) => setReqs(reqs.map((x, j) => (j === i ? { ...x, skillId: e.target.value } : x)))} className="max-w-[14rem]">
                <option value="">Choose a skill</option>
                {skills.map((s) => (
                  <option key={s.id} value={s.id} disabled={reqs.some((x, j) => j !== i && x.skillId === s.id)}>{s.name}</option>
                ))}
              </Select>
              <Select aria-label="Minimum level" value={r.minimum} onChange={(e) => setReqs(reqs.map((x, j) => (j === i ? { ...x, minimum: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 } : x)))} className="w-28">
                {[1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>Level {l}+</option>)}
              </Select>
              <button type="button" className={buttonClass("quiet", "sm")} onClick={() => setReqs(reqs.filter((_, j) => j !== i))}>
                <Icon name="trash" className="size-4" /> Remove
              </button>
            </li>
          ))}
        </ul>
        {reqs.length < 4 ? (
          <button type="button" className={`${buttonClass("secondary", "sm")} mt-2`} onClick={() => setReqs([...reqs, { skillId: "", minimum: 3 }])}>
            <Icon name="plus" className="size-4" /> Add skill
          </button>
        ) : null}
      </fieldset>

      {others.length ? (
        <fieldset className="mt-5">
          <legend className="text-sm font-medium">Starts after</legend>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {others.map((t) => (
              <li key={t.id}>
                <label className="flex min-h-9 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[var(--tn-text)]" checked={deps.includes(t.id)} onChange={(e) => setDeps(e.target.checked ? [...deps, t.id] : deps.filter((d) => d !== t.id))} />
                  {t.title}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
      {error ? <div className="mt-4"><Notice tone="risk">{error}</Notice></div> : null}
    </Modal>
  );
}

export function AssignDialog({ open, onClose, ws, adapter, task, revision, memberIds }: { open: boolean; onClose: () => void; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; task: Task; revision: number; memberIds: readonly string[] }) {
  const tz = ws.timeZone;
  const current = ws.assignments.find((a) => a.taskId === task.id);
  const [memberId, setMemberId] = useState(current?.memberId ?? memberIds[0] ?? "");
  const [start, setStart] = useState(isoToLocalInput(current?.start, tz));
  const [locked, setLocked] = useState(Boolean(task.lockedAssignment));
  const [message, setMessage] = useState<{ tone: "risk" | "warning"; text: string } | null>(null);
  const windows = availabilityFor(ws, memberId, Date.now(), Date.now() + 14 * 24 * 3600_000).slice(0, 6);
  const name = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? id;

  const save = async () => {
    const s = localInputToIso(start, tz);
    if (!memberId || !s) return setMessage({ tone: "risk", text: "Choose a member and a start time." });
    const end = new Date(Date.parse(s) + task.durationMinutes * 60_000).toISOString();
    const res = await adapter.setAssignment(task.id, { memberId, start: s, end, locked }, revision);
    if (!res.ok) return setMessage({ tone: "risk", text: errorText(res.error) });
    if (res.value.violations.length) {
      setMessage({ tone: "warning", text: `Saved, with problems the plan will show: ${res.value.violations.map((v) => v.message).join(" ")}` });
      return;
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Assign "${task.title}"`}
      footer={
        <>
          <button type="button" className={buttonClass()} onClick={onClose}>{message?.tone === "warning" ? "Done" : "Cancel"}</button>
          <button type="button" className={buttonClass("primary")} onClick={save}>Save assignment</button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Member">
          {(id) => (
            <Select id={id} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {memberIds.map((m) => <option key={m} value={m}>{name(m)}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Start" hint={`Ends ${task.durationMinutes} minutes later.`}>{(id, d) => <TextInput id={id} aria-describedby={d} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        {windows.length ? (
          <div>
            <p className="text-xs font-medium text-muted">{name(memberId)}&apos;s free project time</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {windows.map((w) => (
                <li key={w.id}>
                  <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setStart(isoToLocalInput(w.start, tz))}>
                    <span className="font-mono">{new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(w.start))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--tn-text)]" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
          <span>
            Lock this assignment
            <span className="block text-xs text-muted">Rebalancing will keep it exactly here. Problems with a locked task block applying a new plan until fixed.</span>
          </span>
        </label>
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      </div>
    </Modal>
  );
}

export function InviteDialog({ open, onClose, ws, adapter, teamId }: { open: boolean; onClose: () => void; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; teamId: string }) {
  const members = new Set(ws.teamMembers.filter((m) => m.teamId === teamId).map((m) => m.profileId));
  const classmates = new Set(ws.classroomMembers.filter((c) => c.role === "student" && ws.classroomMembers.some((x) => x.profileId === ws.currentUserId && x.classroomId === c.classroomId)).map((c) => c.profileId));
  const candidates = ws.profiles.filter((p) => classmates.has(p.id) && !members.has(p.id) && p.id !== ws.currentUserId);
  const [recipient, setRecipient] = useState(candidates[0]?.id ?? "");
  const [purpose, setPurpose] = useState("");
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const res = await adapter.sendInvitation({ teamId, recipientId: recipient, purpose });
    if (!res.ok) return setError(errorText(res.error));
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite a classmate"
      footer={
        <>
          <button type="button" className={buttonClass()} onClick={onClose}>Cancel</button>
          <button type="button" className={buttonClass("primary")} onClick={send} disabled={!recipient || !purpose.trim()}>Send invitation</button>
        </>
      }
    >
      {candidates.length === 0 ? (
        <Notice>Everyone you can invite is already in this team{ws.mode === "local" ? ". Inviting other students needs accounts, which this build does not have" : ""}.</Notice>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Classmate">
            {(id) => (
              <Select id={id} value={recipient} onChange={(e) => setRecipient(e.target.value)}>
                {candidates.map((p) => <option key={p.id} value={p.id}>{p.displayName} ({p.skills.map((s) => `${s.name} ${s.level}`).join(", ") || "no skills shared"})</option>)}
              </Select>
            )}
          </Field>
          <Field label="What is it for?" hint="They see this with the invitation. It expires 12 hours after you send it.">{(id, d) => <TextInput id={id} aria-describedby={d} value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} placeholder="For example: build the slides" />}</Field>
          {error ? <Notice tone="risk">{error}</Notice> : null}
        </div>
      )}
    </Modal>
  );
}
