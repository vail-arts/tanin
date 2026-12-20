"use client";

import { CodeDialog } from "./Sharing";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { teamOverview } from "@/core/domain/selectors";
import { formatDateTime, formatMinutes, formatTime } from "@/core/domain/time";
import type { Task, WorkspaceSnapshot } from "@/core/domain/types";
import { teamWorkload } from "@/core/workload/app";
import type { AdapterResult } from "@/core/domain/result";
import type { AdapterError, WorkspaceAdapter } from "@/data/adapter";
import { useNow } from "@/features/workspace/hooks";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Empty, Notice, PageHeader, Panel, SkillTags, Status } from "@/features/workspace/ui";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useRoute } from "@/features/workspace/WorkspaceProvider";
import { commentCounts } from "@/core/domain/collab";
import { Conversation } from "@/features/collab/Conversation";
import { TeamSpace } from "@/features/collab/TeamSpace";
import { PreviewPanel } from "./PreviewPanel";
import { AssignDialog, errorText, InviteDialog, knownSkills, TaskEditor } from "./TaskDialogs";
import { TemplateDialog } from "./TemplateDialog";
import { scaleFor, WorkloadBars } from "./WorkloadBars";

const STATUS_LABEL = { todo: "To do", in_progress: "In progress", done: "Done" } as const;
const INVITE_TONE = { pending: "neutral", accepted: "success", declined: "neutral", expired: "warning", cancelled: "neutral" } as const;
const PRIORITY = { 3: "High", 2: "Normal", 1: "Low" } as const;

export function TeamDetailView({ teamId }: { teamId: string }) {
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <WorkspaceGate>{(ws, adapter) => <TeamDetail ws={ws} adapter={adapter} teamId={teamId} />}</WorkspaceGate>
    </div>
  );
}

function TeamDetail({ ws, adapter, teamId }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; teamId: string }) {
  const now = useNow(30_000);
  const route = useRoute();
  const router = useRouter();
  const params = useSearchParams();
  const focusTask = params?.get("task") ?? null;
  const previewOpen = params?.get("preview") === "1";
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [assigning, setAssigning] = useState<Task | null>(null);
  const [templating, setTemplating] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [discussing, setDiscussing] = useState<string | null>(focusTask);
  const [error, setError] = useState<string | null>(null);
  const nowIso = now === null ? null : new Date(Math.floor(now / 60_000) * 60_000).toISOString();
  const workload = useMemo(() => (nowIso ? teamWorkload(ws, teamId, nowIso) : null), [ws, teamId, nowIso]);
  if (now === null || nowIso === null) return null;

  const o = teamOverview(ws, teamId, now);
  const me = ws.teamMembers.find((m) => m.teamId === teamId && m.profileId === ws.currentUserId);
  if (!o || !me) {
    return (
      <>
        <PageHeader title="Team not found" description="It may have been removed, or you are not a member." />
        <Link href={route("teams")} className="text-sm font-medium underline underline-offset-4">Back to teams</Link>
      </>
    );
  }
  const canManage = me.role === "owner" || me.role === "manager";
  const tz = ws.timeZone;
  const name = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Member";
  const titleOf = (id: string) => ws.tasks.find((t) => t.id === id)?.title ?? id;
  const skills = knownSkills(ws);
  const skillName = (id: string) => skills.find((s) => s.id === id)?.name ?? id;
  const setPreview = (on: boolean) => router.replace(`${route("team", teamId)}${on ? "?preview=1" : ""}`, { scroll: false });
  const memberIds = o.members.map((m) => m.profile.id);
  const comments = commentCounts(ws, teamId);
  const wl = workload?.ok ? workload.value : null;
  const activity = ws.notifications
    .filter((n) => n.recipientId === ws.currentUserId && (n.entityId === teamId || o.tasks.some((t) => t.task.id === n.entityId)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const quick = async <T,>(fn: () => Promise<AdapterResult<T, AdapterError>>) => {
    setError(null);
    const res = await fn();
    if (!res.ok) setError(errorText(res.error));
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm">
        <Link href={route("teams")} className="text-muted underline-offset-4 hover:underline">Teams</Link>
      </nav>
      <PageHeader
        title={o.team.name}
        description={
          <>
            {o.team.purpose ? <span className="block">{o.team.purpose}</span> : null}
            <span className="block">
              Due <time dateTime={o.team.dueAt} className="font-mono text-sm">{formatDateTime(o.team.dueAt, tz)}</time>
            </span>
          </>
        }
        actions={
          <>
            {canManage ? <button type="button" className={buttonClass()} onClick={() => setTemplating(true)}><Icon name="template" className="size-4" /> From a template</button> : null}
            {canManage ? <button type="button" className={buttonClass()} onClick={() => setEditing("new")}><Icon name="plus" className="size-4" /> Add task</button> : null}
            <button type="button" className={buttonClass("primary")} onClick={() => setPreview(!previewOpen)} aria-expanded={previewOpen}>
              {previewOpen ? "Hide preview" : "Preview balance"}
            </button>
          </>
        }
      />
      {error ? <div className="mb-4"><Notice tone="risk">{error}</Notice></div> : null}

      <div className="flex flex-col gap-4">
        {previewOpen ? <PreviewPanel ws={ws} adapter={adapter} teamId={teamId} nowIso={nowIso} onClose={() => setPreview(false)} /> : null}

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Panel title="Workload now" action={wl ? <span className="font-mono text-xs text-muted">revision {wl.revision}</span> : null}>
              {!workload ? null : !workload.ok ? (
                <Notice tone="warning">{workload.errors.map((e) => e.message).join(" ")}</Notice>
              ) : (
                <>
                  <WorkloadBars metrics={wl!.metrics} nameOf={name} scaleMax={scaleFor(wl!.metrics)} label="Current workload" />
                  <p className="mt-3 text-xs text-muted">
                    Bar outline: free project time before the deadline (availability minus school, tuition, exams and other blocked time). Solid: assigned work.
                  </p>
                  {wl!.overloadedMemberIds.length || wl!.violations.length ? (
                    <div className="mt-4">
                      <Notice tone="risk">
                        <p className="font-medium">
                          {wl!.overloadedMemberIds.length ? `${wl!.overloadedMemberIds.map(name).join(", ")} ${wl!.overloadedMemberIds.length === 1 ? "has" : "have"} more work than free time. ` : ""}
                          {wl!.violations.length ? `${wl!.violations.length} problem${wl!.violations.length === 1 ? "" : "s"} in the current plan:` : ""}
                        </p>
                        <ul className="mt-1 list-disc pl-5">{wl!.violations.slice(0, 6).map((v, i) => <li key={i}>{v.message}</li>)}</ul>
                        {!previewOpen ? <button type="button" className={`${buttonClass("secondary", "sm")} mt-2`} onClick={() => setPreview(true)}>Preview a rebalance</button> : null}
                      </Notice>
                    </div>
                  ) : (
                    <p className="mt-3 flex items-center gap-1.5 text-sm text-success"><Icon name="check" className="size-4" /> Nobody is over their free time.</p>
                  )}
                </>
              )}
            </Panel>

            <Panel title={`Tasks (${o.tasks.length})`}>
              {o.tasks.length === 0 ? (
                <Empty action={canManage ? <span className="flex flex-wrap gap-2"><button type="button" className={buttonClass("primary", "sm")} onClick={() => setTemplating(true)}>Start from a template</button><button type="button" className={buttonClass("secondary", "sm")} onClick={() => setEditing("new")}>Add task</button></span> : undefined}>No tasks yet.</Empty>
              ) : (
                <ul className="-my-2 divide-y divide-line">
                  {o.tasks.map(({ task, assignment, owner }) => (
                    <li key={task.id} id={`task-${task.id}`} className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between [&>div:first-child]:flex-1 ${focusTask === task.id ? "-mx-2 rounded-xl bg-silver-soft px-2" : ""}`}>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-medium">
                          <span className={task.status === "done" ? "text-muted line-through" : ""}>{task.title}</span>
                          {task.lockedAssignment ? <Status tone="neutral" icon="lock">Locked</Status> : null}
                          {task.status !== "todo" ? <Status tone={task.status === "done" ? "success" : "neutral"}>{STATUS_LABEL[task.status]}</Status> : null}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          <span className="font-mono">{formatMinutes(task.durationMinutes)}</span>, {PRIORITY[task.priority]} priority, due <span className="font-mono">{formatDateTime(task.dueAt, tz)}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Needs {task.requiredSkills.length ? task.requiredSkills.map((r) => `${skillName(r.skillId)} ${r.minimum}+`).join(", ") : "no specific skill"}
                          {task.dependencyIds.length ? `. After ${task.dependencyIds.map(titleOf).join(", ")}` : ""}
                        </p>
                        <p className="mt-1 text-sm">
                          {owner && assignment ? (
                            <>
                              {owner.displayName} <span className="font-mono text-xs text-muted">{formatDateTime(assignment.start, tz)}–{formatTime(assignment.end, tz)}</span>
                            </>
                          ) : (
                            <span className="text-muted">No owner yet</span>
                          )}
                        </p>
                        <button
                          type="button"
                          className="mt-1.5 inline-flex min-h-8 items-center gap-1.5 rounded-lg text-xs text-muted hover:text-ink"
                          aria-expanded={discussing === task.id}
                          aria-controls={`comments-${task.id}`}
                          onClick={() => setDiscussing(discussing === task.id ? null : task.id)}
                        >
                          <Icon name="comment" className="size-4" />
                          {comments.get(task.id) ? `${comments.get(task.id)} comment${comments.get(task.id) === 1 ? "" : "s"}` : "Comment"}
                        </button>
                        {discussing === task.id ? (
                          <div id={`comments-${task.id}`} className="tn-tab-in mt-2 rounded-2xl border border-dashed border-line p-2">
                            <Conversation ws={ws} adapter={adapter} scope="task" scopeId={task.id} label={`Comments on ${task.title}`} empty="No comments yet." compact />
                          </div>
                        ) : null}
                      </div>
                      {canManage && task.status !== "done" ? (
                        <div className="flex shrink-0 flex-wrap gap-1">
                          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setAssigning(task)}>Assign</button>
                          {assignment ? (
                            <button
                              type="button"
                              className={buttonClass("quiet", "sm")}
                              aria-label={task.lockedAssignment ? `Unlock ${task.title}` : `Lock ${task.title}`}
                              onClick={() => quick(() => adapter.setAssignment(task.id, { memberId: assignment.memberId, start: assignment.start, end: assignment.end, locked: !task.lockedAssignment }, o.team.revision))}
                            >
                              <Icon name={task.lockedAssignment ? "unlock" : "lock"} className="size-4" /> {task.lockedAssignment ? "Unlock" : "Lock"}
                            </button>
                          ) : null}
                          <button type="button" className={buttonClass("quiet", "sm")} onClick={() => setEditing(task)} aria-label={`Edit ${task.title}`}>
                            <Icon name="edit" className="size-4" /> Edit
                          </button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <TeamSpace ws={ws} adapter={adapter} teamId={teamId} />
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Panel title="Members" action={canManage && ws.mode !== "local" ? <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setInviting(true)}><Icon name="plus" className="size-4" /> Invite</button> : null}>
              <ul className="flex flex-col gap-3">
                {o.members.map(({ membership, profile }) => {
                  const m = wl?.metrics.find((x) => x.memberId === profile.id);
                  return (
                    <li key={membership.id}>
                      <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium">
                        <span>
                          {profile.displayName}
                          {membership.role !== "member" ? <span className="ml-2 text-xs font-normal text-muted">{membership.role === "owner" ? "Owner" : "Manager"}</span> : null}
                        </span>
                        {m ? <span className="font-mono text-xs font-normal text-muted">{m.capacityMinutes} min free</span> : null}
                      </p>
                      <div className="mt-1"><SkillTags skills={profile.skills} /></div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-4 text-xs text-muted">Teammates see skills and free project time only. School, tuition and exam labels stay private.</p>
            </Panel>

            <Panel title="Invitations">
              {o.invitations.length === 0 ? <Empty>No invitations.</Empty> : (
                <ul className="flex flex-col gap-3">
                  {o.invitations.map((inv) => (
                    <li key={inv.id} className="text-sm">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {inv.recipient?.displayName ?? "Unknown student"}
                        <Status tone={INVITE_TONE[inv.effectiveStatus]} icon={inv.effectiveStatus === "pending" ? "clock" : undefined}>
                          {inv.effectiveStatus[0]!.toUpperCase() + inv.effectiveStatus.slice(1)}
                        </Status>
                      </p>
                      <p className="mt-0.5 text-muted">For: {inv.purpose}</p>
                      {inv.effectiveStatus === "pending" ? (
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-muted">
                          <span>Expires <time dateTime={inv.expiresAt} className="font-mono text-xs">{formatDateTime(inv.expiresAt, tz)}</time></span>
                          {inv.senderId === ws.currentUserId ? <button type="button" className={buttonClass("quiet", "sm")} onClick={() => quick(() => adapter.cancelInvitation(inv.id))}>Cancel</button> : null}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Activity">
              {activity.length === 0 ? <Empty>No activity yet.</Empty> : (
                <ul className="flex flex-col gap-2.5 text-sm">
                  {activity.map((n) => (
                    <li key={n.id}>
                      <p>{n.message}</p>
                      <time dateTime={n.createdAt} className="font-mono text-xs text-muted">{formatDateTime(n.createdAt, tz)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </div>

      {editing ? <TaskEditor open onClose={() => setEditing(null)} ws={ws} adapter={adapter} projectId={o.team.projectId} task={editing === "new" ? null : editing} /> : null}
      {assigning ? <AssignDialog open onClose={() => setAssigning(null)} ws={ws} adapter={adapter} task={assigning} revision={o.team.revision} memberIds={memberIds} /> : null}
      {templating ? <TemplateDialog open onClose={() => setTemplating(false)} ws={ws} adapter={adapter} projectId={o.team.projectId} projectDueAt={o.team.dueAt} /> : null}
      {inviting && ws.mode === "live" ? <CodeDialog onClose={() => setInviting(false)} /> : inviting ? <InviteDialog open onClose={() => setInviting(false)} ws={ws} adapter={adapter} teamId={teamId} /> : null}
    </>
  );
}
