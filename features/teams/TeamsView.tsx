"use client";

import { Sharing, enterTeam, sharingInfo } from "./Sharing";
import { LIVE_MODE_CONFIGURED } from "@/data/live/adapter";
import Link from "next/link";
import { useState } from "react";
import { effectiveInvitationStatus } from "@/core/domain/invitations";
import { myTeams, teamOverview } from "@/core/domain/selectors";
import { formatDateTime, formatMinutes } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, isoToLocalInput, localInputToIso, Modal, TextArea, TextInput } from "@/features/ui/forms";
import { SketchUnderline } from "@/features/ui/sketch";
import { useNow } from "@/features/workspace/hooks";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Empty, Notice, PageHeader } from "@/features/workspace/ui";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useRoute, useWorkspaceState } from "@/features/workspace/WorkspaceProvider";
import { errorText } from "./TaskDialogs";

export function TeamsView() {
  const [creating, setCreating] = useState(false);
  const workspace = useWorkspaceState();
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title="Teams"
        description="Project teams you belong to. People join only by accepting an invitation, which expires after 12 hours."
        actions={workspace.status === "ready" && workspace.snapshot.mode !== "live" &&
          <button type="button" className={buttonClass("primary", "sm")} onClick={() => setCreating(true)}>
            <Icon name="plus" className="size-4" /> New team
          </button>
        }
      />
      <WorkspaceGate>
        {(ws, adapter) => (
          <>
            <Sharing ws={ws} />
            <ReceivedInvitations ws={ws} adapter={adapter} />
            <TeamList ws={ws} onCreate={() => setCreating(true)} />
            <CreateTeamDialog open={creating} onClose={() => setCreating(false)} ws={ws} adapter={adapter} />
          </>
        )}
      </WorkspaceGate>
    </div>
  );
}

function TeamList({ ws, onCreate }: { ws: WorkspaceSnapshot; onCreate: () => void }) {
  const now = useNow();
  const route = useRoute();
  if (now === null) return null;
  const teams = myTeams(ws);
  if (teams.length === 0) {
    return (
      <Empty action={<button type="button" className={buttonClass("secondary", "sm")} onClick={onCreate}>Start a team</button>}>
        {ws.mode === "local" ? "No local teams yet. Start a team to plan your project." : "You are not in a project team yet. Start one and invite classmates, or accept an invitation."}
      </Empty>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {teams.map((team) => {
        const o = teamOverview(ws, team.id, now)!;
        const pending = o.invitations.filter((i) => i.effectiveStatus === "pending").length;
        const open = o.tasks.filter((t) => t.task.status !== "done");
        const openMinutes = open.reduce((s, t) => s + t.task.durationMinutes, 0);
        const unassigned = open.filter((t) => t.assignment === null).length;
        return (
          <li key={team.id}>
            <Link
              href={route("team", team.id)}
              className="group block h-full rounded-2xl border border-ink bg-surface p-4 transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-hard focus-visible:shadow-hard"
            >
              <h2 className="text-base font-semibold">{team.name}</h2>
              {team.purpose ? <p className="mt-1 text-sm text-muted">{team.purpose}</p> : null}
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-dashed border-line pt-3 text-sm">
                <div>
                  <dt className="text-xs text-muted">Due</dt>
                  <dd><time dateTime={team.dueAt} className="font-mono text-xs">{formatDateTime(team.dueAt, ws.timeZone)}</time></dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Members</dt>
                  <dd className="font-mono">{o.members.length}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Open work</dt>
                  <dd className="font-mono">{formatMinutes(openMinutes)}</dd>
                </div>
              </dl>
              {unassigned || pending ? (
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  {unassigned ? <span>{unassigned} task{unassigned === 1 ? "" : "s"} without an owner</span> : null}
                  {pending ? <span>{pending} invitation{pending === 1 ? "" : "s"} waiting</span> : null}
                </p>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ReceivedInvitations({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const now = useNow(30_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "risk"; text: string } | null>(null);
  if (now === null) return null;
  const mine = ws.invitations
    .filter((i) => i.recipientId === ws.currentUserId && effectiveInvitationStatus(i, now) === "pending")
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  if (mine.length === 0 && !message) return null;

  const respond = async (id: string, response: "accepted" | "declined") => {
    setBusy(id);
    const res = await adapter.respondToInvitation(id, response);
    setBusy(null);
    setMessage(res.ok ? { tone: "success", text: response === "accepted" ? "You joined the team." : "Invitation declined." } : { tone: "risk", text: errorText(res.error) });
  };

  return (
    <section aria-labelledby="inv-heading" className="mb-8">
      <h2 id="inv-heading" className="relative inline-block text-sm font-semibold">
        Invitations for you
        <SketchUnderline className="absolute -bottom-1.5 left-0 w-full text-silver" />
      </h2>
      {message ? <div className="mt-3"><Notice tone={message.tone}>{message.text}</Notice></div> : null}
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {mine.map((inv) => {
          const team = ws.teams.find((t) => t.id === inv.teamId);
          const sender = ws.profiles.find((p) => p.id === inv.senderId);
          const leftMin = Math.max(0, Math.round((Date.parse(inv.expiresAt) - now) / 60_000));
          return (
            <li key={inv.id} className="tn-ruled rounded-2xl border border-dashed border-ink bg-surface p-4">
              <p className="text-sm">
                <strong>{sender?.displayName ?? "Someone"}</strong> invited you to <strong>{team?.name ?? "a team"}</strong>.
              </p>
              <p className="mt-1 text-sm text-muted">“{inv.purpose}”</p>
              <p className="mt-2 text-xs text-muted">
                Expires in <span className="font-mono">{formatMinutes(leftMin)}</span>. Nothing changes until you accept.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={buttonClass("primary", "sm")} disabled={busy === inv.id} onClick={() => void respond(inv.id, "accepted")}>
                  Accept and join
                </button>
                <button type="button" className={buttonClass("secondary", "sm")} disabled={busy === inv.id} onClick={() => void respond(inv.id, "declined")}>
                  Decline
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CreateTeamDialog({ open, onClose, ws, adapter }: { open: boolean; onClose: () => void; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const route = useRoute();
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [due, setDue] = useState(() => isoToLocalInput(new Date(Date.now() + 7 * 86_400_000).toISOString(), ws.timeZone));
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const dueAt = localInputToIso(due, ws.timeZone);
    if (!name.trim()) return setError("Give the team a name.");
    if (!dueAt) return setError("Pick a due date and time.");
    if (Date.parse(dueAt) <= Date.now()) return setError("The due date must be in the future.");
    const input = { name: name.trim(), dueAt, ...(purpose.trim() ? { purpose: purpose.trim() } : {}) };
    if (share && ws.mode === "local") {
      setBusy(true);
      const message = await enterTeam(ws, input);
      if (message) { setBusy(false); setError(message); }
      return;
    }
    const res = await adapter.createTeam(input);
    if (!res.ok) return setError(errorText(res.error));
    setCreated(res.value.id);
    setName("");
    setPurpose("");
  };

  const close = () => {
    setShare(false);
    setCreated(null);
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={created ? "Team created" : "Start a team"}
      footer={
        created ? (
          <>
            <button type="button" className={buttonClass("secondary")} onClick={close}>Close</button>
            <Link href={route("team", created)} className={buttonClass("primary")} onClick={close}>Open the team</Link>
          </>
        ) : (
          <>
            <button type="button" className={buttonClass("secondary")} onClick={close}>Cancel</button>
            <button type="submit" disabled={busy} form="create-team" className={buttonClass("primary")}>Create team</button>
          </>
        )
      }
    >
      {created ? (
        <p className="text-sm">{ws.mode === "local" ? "Saved on this browser. Open the team to add tasks." : "You are the owner. Add tasks and invite classmates from the team page."}</p>
      ) : (
        <form id="create-team" onSubmit={(e) => void submit(e)} className="grid gap-4">
          <Field label="Team name">{(id) => <TextInput id={id} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required />}</Field>
          <Field label="What is it for?" hint="Optional. Visible to members.">
            {(id, d) => <TextArea id={id} aria-describedby={d} rows={2} maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} />}
          </Field>
          <Field label="Due">{(id) => <TextInput id={id} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} required />}</Field>
          {ws.mode === "local" && LIVE_MODE_CONFIGURED && <label className="text-sm"><input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} /> Share by invitation</label>}
          {share && <p className="text-sm text-muted">{sharingInfo}</p>}
          {error ? <Notice tone="risk">{error}</Notice> : null}
        </form>
      )}
    </Modal>
  );
}
