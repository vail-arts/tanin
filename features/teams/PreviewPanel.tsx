"use client";

import { canPlanTeam } from "@/core/domain/permissions";
import { useMemo, useState } from "react";
import { toPlanRequest } from "@/core/domain/planning";
import { formatDateTime, formatTime } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { teamPreview, type WhatIf } from "@/core/workload/app";
import { explainAssignment, explainUnassigned } from "@/core/workload/explain";
import type { WorkspaceAdapter } from "@/data/adapter";
import { isoToLocalInput, localInputToIso, TextInput } from "@/features/ui/forms";
import { SketchArrow } from "@/features/ui/sketch";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Notice, Status } from "@/features/workspace/ui";
import { errorText } from "./TaskDialogs";
import { scaleFor, WorkloadBars } from "./WorkloadBars";

const CHANGE_LABEL = { moved: "New time", reassigned: "New owner", added: "Newly scheduled", removed: "Loses its slot", unchanged: "Unchanged", still_unassigned: "Still unassigned" } as const;

function Stat({ label, before, after, unit = "", better }: { label: string; before: number; after: number; unit?: string; better: "lower" | "higher" }) {
  const improved = better === "lower" ? after < before : after > before;
  const worse = better === "lower" ? after > before : after < before;
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 flex items-baseline gap-2 font-mono text-sm">
        <span className="text-muted">{before}{unit}</span>
        <span aria-hidden="true">to</span>
        <span className={`font-semibold ${improved ? "text-success" : worse ? "text-risk" : ""}`}>{after}{unit}</span>
        <span className="sr-only">{improved ? "(better)" : worse ? "(worse)" : "(same)"}</span>
      </dd>
    </div>
  );
}

export function PreviewPanel({ ws, adapter, teamId, nowIso, onClose }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; teamId: string; nowIso: string; onClose: () => void }) {
  const tz = ws.timeZone;
  const team = ws.teams.find((t) => t.id === teamId)!;
  const canPlan = canPlanTeam(ws, teamId);
  const [away, setAway] = useState<string[]>([]);
  const [earlier, setEarlier] = useState("");
  const [confirmed, confirm] = useState<string | null>(null);
  const planKey = JSON.stringify([teamId, team.revision, nowIso, away, earlier]);
  const ack = confirmed === planKey;
  const setAck = (checked: boolean) => confirm(checked ? planKey : null);
  const [status, setStatus] = useState<{ tone: "risk" | "success" | "warning"; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const earlierIso = earlier ? localInputToIso(earlier, tz) : null;
  const scenario: WhatIf = useMemo(() => ({ ...(away.length ? { unavailableMemberIds: away } : {}), ...(earlier ? { projectDueAt: earlierIso ?? "" } : {}) }), [away, earlier, earlierIso]);
  const preview = useMemo(() => teamPreview(ws, teamId, nowIso, scenario), [ws, teamId, nowIso, scenario]);
  const req = useMemo(() => toPlanRequest(ws, teamId, nowIso), [ws, teamId, nowIso]);
  const name = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Member";
  const title = (id: string) => ws.tasks.find((t) => t.id === id)?.title ?? id;
  const members = ws.teamMembers.filter((m) => m.teamId === teamId).map((m) => m.profileId);

  if (!preview.ok) {
    return (
      <Notice tone="risk">
        This team can&apos;t be planned right now: {preview.errors.map((e) => e.message).join(" ")}
        <button type="button" className={`${buttonClass("secondary", "sm")} ml-2`} onClick={() => { setAway([]); setEarlier(""); }}>Clear what-if</button>
      </Notice>
    );
  }
  const p = preview.value;
  const scale = scaleFor(p.currentMetrics, p.result.metrics);
  const changes = p.changes.filter((c) => c.kind !== "unchanged" && c.kind !== "still_unassigned");
  const blocked = !p.result.canApply;
  const needsAck = p.requiresAcknowledgement && !ack;

  const apply = async () => {
    setStatus(null);
    const res = await adapter.applyPlan(teamId, p.requestRevision, { acknowledgeUnassigned: ack });
    if (!res.ok) {
      setStatus({ tone: res.error.code === "STALE_REVISION" ? "warning" : "risk", text: res.error.code === "STALE_REVISION" ? "The team changed while you were looking. The preview below is now up to date; check it and apply again." : errorText(res.error) });
      return;
    }
    setStatus({ tone: "success", text: "Plan applied. Everyone's current workload now matches the plan below." });
    setAck(false);
  };

  const saveDeadline = async () => {
    if (!earlierIso) return;
    const res = await adapter.update("teams", teamId, { dueAt: earlierIso });
    if (!res.ok) return setStatus({ tone: "risk", text: errorText(res.error) });
    setEarlier("");
    setStatus({ tone: "success", text: "Project deadline saved. The preview now uses it as the real deadline." });
  };

  return (
    <section aria-labelledby="preview-title" className="rounded-2xl border border-ink bg-surface shadow-hard-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 id="preview-title" className="text-[15px] font-semibold">Balance preview</h2>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted">revision {p.requestRevision}</span>
          <button type="button" className={buttonClass("quiet", "sm")} onClick={onClose}>Discard</button>
        </div>
      </div>
      <div className="flex flex-col gap-5 p-4">
        <p className="text-sm text-muted">
          A suggested plan from the same data, calculated in your browser. Nothing changes until you apply it. Engine {p.result.algorithmVersion}
          {p.improvement.accepted ? `, improved in ${p.improvement.accepted} of ${p.improvement.attempts} tried moves` : ""}.
        </p>

        {/* What-if */}
        <fieldset className="rounded-xl border border-dashed border-silver px-3 py-3">
          <legend className="px-1 text-sm font-medium">What if</legend>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div>
              <p className="text-xs text-muted">Someone can&apos;t work on it</p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {members.map((id) => (
                  <li key={id}>
                    <label className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border px-2 text-[13px] ${away.includes(id) ? "border-ink bg-silver-soft" : "border-line"}`}>
                      <input type="checkbox" className="size-3.5 accent-[var(--tn-text)]" checked={away.includes(id)} onChange={(e) => { setAck(false); setAway(e.target.checked ? [...away, id] : away.filter((x) => x !== id)); }} />
                      {name(id)}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Earlier deadline
              <TextInput type="datetime-local" value={earlier} max={isoToLocalInput(team.dueAt, tz)} onChange={(e) => { setAck(false); setEarlier(e.target.value); }} className="w-auto" />
            </label>
            {p.scenarioApplied ? (
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => { setAway([]); setEarlier(""); }}>
                <Icon name="refresh" className="size-4" /> Back to real data
              </button>
            ) : null}
          </div>
          {p.scenarioApplied ? <p className="mt-2 text-xs text-warning">Showing a what-if. It is never saved; clear it to apply the real plan{earlierIso ? ", or save the earlier deadline for real" : ""}.</p> : null}
          {canPlan && earlierIso ? <button type="button" className={`${buttonClass("secondary", "sm")} mt-2`} onClick={saveDeadline}>Save {formatDateTime(earlierIso, tz)} as the project deadline</button> : null}
        </fieldset>

        {/* Before and after on one scale */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_auto_1fr]">
          <div>
            <h3 className="mb-3 text-sm font-semibold">Now</h3>
            <WorkloadBars metrics={p.currentMetrics} nameOf={name} scaleMax={scale} label="Current workload" />
          </div>
          <SketchArrow className="mx-auto hidden h-6 w-16 self-center text-silver lg:block" />
          <div>
            <h3 className="mb-3 text-sm font-semibold">With this plan</h3>
            <WorkloadBars metrics={p.result.metrics} nameOf={name} scaleMax={scale} label="Proposed workload" />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Overload" before={p.current.stats.overloadMinutes} after={p.proposedStats.overloadMinutes} unit=" min" better="lower" />
          <Stat label="Busiest member" before={Math.round(p.current.stats.maxUtilisation)} after={Math.round(p.proposedStats.maxUtilisation)} unit="%" better="lower" />
          <Stat label="Unevenness" before={Math.round(p.current.stats.utilisationSpread)} after={Math.round(p.proposedStats.utilisationSpread)} unit=" pts" better="lower" />
          <Stat label="Rule problems" before={p.current.violations.length} after={0} better="lower" />
        </dl>

        {/* Changes with reasons */}
        <div>
          <h3 className="text-sm font-semibold">Changes ({changes.length})</h3>
          {changes.length === 0 ? <p className="mt-1 text-sm text-muted">The current plan already matches.</p> : (
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {changes.map((c) => {
                const a = p.result.assignments.find((x) => x.taskId === c.taskId);
                const u = p.result.unassigned.find((x) => x.taskId === c.taskId);
                const why = req.ok && a ? explainAssignment(a, req.value, name, p.diagnostics[c.taskId] ?? []) : u ? explainUnassigned(u.reasonCodes, p.diagnostics[c.taskId] ?? [], name) : [];
                const expanded = open === c.taskId;
                return (
                  <li key={c.taskId} className="px-3 py-2.5 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{title(c.taskId)}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {c.from ? `${name(c.from.memberId)} ${formatTime(c.from.start, tz)}` : "No owner"}
                          <span aria-hidden="true"> → </span><span className="sr-only"> becomes </span>
                          {c.to ? <span className="font-medium text-ink">{name(c.to.memberId)} {formatDateTime(c.to.start, tz)}</span> : <span className="font-medium text-risk">unassigned</span>}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Status tone={c.kind === "removed" || c.kind === "still_unassigned" ? "risk" : "neutral"}>{CHANGE_LABEL[c.kind]}</Status>
                        {why.length ? (
                          <button type="button" className={buttonClass("quiet", "sm")} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : c.taskId)}>
                            Why <Icon name={expanded ? "chevronUp" : "chevronDown"} className="size-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {expanded ? (
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted">
                        {why.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {p.result.conflicts.length ? (
          <Notice tone="risk">
            <p className="font-medium">Locked assignments need fixing before this plan can be applied:</p>
            <ul className="mt-1 list-disc pl-5">{p.result.conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
          </Notice>
        ) : null}

        {p.result.unassigned.length ? (
          <Notice tone="warning">
            <p className="font-medium">{p.result.unassigned.length} task{p.result.unassigned.length === 1 ? "" : "s"} cannot be placed with the current time, skills and deadlines:</p>
            <ul className="mt-1 list-disc pl-5">
              {p.result.unassigned.map((u) => (
                <li key={u.taskId}>
                  <span className="font-medium">{title(u.taskId)}</span>: {explainUnassigned(u.reasonCodes, p.diagnostics[u.taskId] ?? [], name)[0]}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs">Options: add free time, invite someone with the skill, extend the deadline or shorten the task.</p>
          </Notice>
        ) : null}

        {status ? <Notice tone={status.tone}>{status.text}</Notice> : null}

        <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          {p.requiresAcknowledgement ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--tn-text)]" checked={ack} onChange={(e) => setAck(e.target.checked)} disabled={p.scenarioApplied || blocked} />
              <span>I understand {p.result.unassigned.length} task{p.result.unassigned.length === 1 ? "" : "s"} will stay open without an owner.</span>
            </label>
          ) : <span />}
          {canPlan ? (
            <button type="button" className={buttonClass("primary")} onClick={apply} disabled={p.scenarioApplied || blocked || needsAck || changes.length === 0}>
              Apply plan
            </button>
          ) : (
            <p className="text-sm text-muted">Only the team owner or a manager can apply a plan. What-ifs are open to everyone.</p>
          )}
        </div>
      </div>
    </section>
  );
}
