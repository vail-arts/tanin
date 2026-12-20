"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { canMessage } from "@/core/domain/collab";
import type { Profile, WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, Modal, Select, TextInput } from "@/features/ui/forms";
import { SketchCircle } from "@/features/ui/sketch";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Empty, Initials, Notice, PageHeader, SkillTags } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useRoute } from "@/features/workspace/WorkspaceProvider";
import { Coverflow } from "./Coverflow";

type View = "browse" | "list";

export function PeopleView() {
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader title="People" description="Classmates and teammates who share a workspace with you." />
      <WorkspaceGate>{(ws, adapter) => <People ws={ws} adapter={adapter} />}</WorkspaceGate>
    </div>
  );
}

function classmatesOf(ws: WorkspaceSnapshot): Profile[] {
  const mine = new Set(ws.classroomMembers.filter((m) => m.profileId === ws.currentUserId).map((m) => m.classroomId));
  const ids = new Set(ws.classroomMembers.filter((m) => mine.has(m.classroomId) && m.role === "student" && m.profileId !== ws.currentUserId).map((m) => m.profileId));
  if (ws.mode === "live") for (const m of ws.teamMembers) if (m.profileId !== ws.currentUserId) ids.add(m.profileId);
  return ws.profiles.filter((p) => ids.has(p.id)).sort((a, b) => a.displayName.localeCompare(b.displayName));
}

function People({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const route = useRoute();
  const [query, setQuery] = useState("");
  const [skill, setSkill] = useState<string | null>(null);
  const [view, setView] = useState<View>("browse");
  const [index, setIndex] = useState(0);
  const [inviting, setInviting] = useState<Profile | null>(null);
  const searchId = useId();
  const all = useMemo(() => classmatesOf(ws), [ws]);
  const skills = useMemo(() => [...new Set(all.flatMap((p) => p.skills.map((s) => s.name)))].sort(), [all]);
  const q = query.trim().toLowerCase();
  const people = all.filter(
    (p) =>
      (!skill || p.skills.some((s) => s.name === skill)) &&
      (!q || p.displayName.toLowerCase().includes(q) || p.skills.some((s) => s.name.toLowerCase().includes(q)) || p.interests.some((i) => i.toLowerCase().includes(q))),
  );

  if (all.length === 0) {
    return (
      <Empty>
        {ws.mode === "local"
          ? "There is no class list yet. Open a shared team to see its members, or try the classroom demo."
          : ws.mode === "live" ? "Invite a teammate from the team page." : "No classmates yet."}
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-sm">
          <label htmlFor={searchId} className="mb-1 block text-sm font-medium">Search by name, skill or interest</label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            placeholder="For example: presentation"
            className="min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm placeholder:text-muted focus:border-ink"
          />
        </div>
        <div role="group" aria-label="Layout" className="flex rounded-xl border border-ink p-0.5">
          {(["browse", "list"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-8 rounded px-3 text-xs font-medium ${view === v ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>
              {v === "browse" ? "Browse" : "List"}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Filter by skill" className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={skill === null} onClick={() => setSkill(null)} className={`min-h-8 rounded-full border px-3 text-xs ${skill === null ? "border-ink bg-ink text-surface" : "border-line hover:border-ink"}`}>
          Any skill
        </button>
        {skills.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={skill === s}
            onClick={() => {
              setSkill(skill === s ? null : s);
              setIndex(0);
            }}
            className={`min-h-8 rounded-full border px-3 text-xs ${skill === s ? "border-ink bg-ink text-surface" : "border-line hover:border-ink"}`}
          >
            {s}
          </button>
        ))}
      </div>
      <p className="sr-only" role="status">{people.length} people shown</p>
      {people.length === 0 ? (
        <Empty>No classmates match these filters.</Empty>
      ) : view === "browse" ? (
        <Coverflow
          items={people}
          keyOf={(p) => p.id}
          labelOf={(p) => p.displayName}
          index={Math.min(index, people.length - 1)}
          onIndex={setIndex}
          render={(p, active) => <ProfileCard p={p} active={active} onInvite={ws.mode === "live" ? undefined : () => setInviting(p)} messageHref={ws.mode !== "local" && canMessage(ws, p.id) ? `${route("messages")}?to=${encodeURIComponent(p.id)}` : null} />}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {people.map((p) => (
            <li key={p.id} className="flex gap-3 rounded-2xl border border-line bg-surface p-4">
              <Initials name={p.displayName} className="size-10 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{p.displayName}</p>
                <p className="mb-2 text-xs text-muted">{meta(p)}</p>
                <SkillTags skills={p.skills} />
                <span className="mt-2 -ml-2 flex flex-wrap gap-1">
                  {ws.mode !== "live" && <button type="button" className={buttonClass("quiet", "sm")} onClick={() => setInviting(p)}>
                    Invite to a team
                  </button>}
                  {ws.mode !== "local" && canMessage(ws, p.id) ? (
                    <Link href={`${route("messages")}?to=${encodeURIComponent(p.id)}`} className={buttonClass("quiet", "sm")}>
                      <Icon name="chat" className="size-4" /> Message
                    </Link>
                  ) : null}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {inviting ? <InviteToTeam key={inviting.id} person={inviting} ws={ws} adapter={adapter} onClose={() => setInviting(null)} /> : null}
    </div>
  );
}

const meta = (p: Profile) => [p.classLevel ? `Class ${p.classLevel}` : null, p.stream, p.section ? `Section ${p.section}` : null].filter(Boolean).join(", ");

/** A paper index card: ruled lines, a sketched ring around the initials, skills as levels on a five-dot scale. */
function ProfileCard({ p, active, onInvite, messageHref }: { p: Profile; active: boolean; onInvite?: () => void; messageHref: string | null }) {
  return (
    <article className={`tn-ruled flex h-[19rem] flex-col rounded-2xl border border-ink bg-surface p-4 sm:h-[21rem] ${active ? "shadow-hard" : ""}`}>
      <div className="flex items-center gap-3">
        <span className="relative grid size-14 place-items-center">
          <Initials name={p.displayName} className="size-11 border-0 text-base" />
          <SketchCircle className="absolute inset-0 size-14 text-ink" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{p.displayName}</h2>
          <p className="truncate text-xs text-muted">{meta(p)}</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-1.5">
        {p.skills.slice(0, 4).map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{s.name}</span>
            <span className="flex gap-0.5" aria-label={`level ${s.level} of 5`}>
              {[1, 2, 3, 4, 5].map((n) => <span key={n} className={`size-2 rounded-full border border-ink ${n <= s.level ? "bg-ink" : ""}`} />)}
            </span>
          </li>
        ))}
        {p.skills.length === 0 ? <li className="text-sm text-muted">No skills shared yet</li> : null}
      </ul>
      {p.interests.length ? <p className="mt-3 line-clamp-2 text-xs text-muted">Into {p.interests.join(", ")}</p> : null}
      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        {onInvite && <button type="button" className={buttonClass("primary", "sm")} onClick={onInvite} tabIndex={active ? 0 : -1}>
          <Icon name="plus" className="size-4" /> Invite to a team
        </button>}
        {messageHref ? (
          <Link href={messageHref} className={buttonClass("secondary", "sm")} tabIndex={active ? 0 : -1}>
            <Icon name="chat" className="size-4" /> Message
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function InviteToTeam({ person, ws, adapter, onClose }: { person: Profile; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; onClose: () => void }) {
  const manageable = ws.teams.filter((t) =>
    ws.teamMembers.some((m) => m.teamId === t.id && m.profileId === ws.currentUserId && (m.role === "owner" || m.role === "manager")) &&
    !ws.teamMembers.some((m) => m.teamId === t.id && m.profileId === person.id),
  );
  const [teamId, setTeamId] = useState(manageable[0]?.id ?? "");
  const [purpose, setPurpose] = useState("");
  const [sent, setSent] = useState(false);
  const { run, error, busy } = useMutation();
  const send = async () => {
    if (await run(() => adapter.sendInvitation({ teamId, recipientId: person.id, purpose: purpose.trim() }))) setSent(true);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={sent ? "Invitation sent" : `Invite ${person.displayName}`}
      footer={
        sent || manageable.length === 0 ? (
          <button type="button" className={buttonClass("primary")} onClick={onClose}>Done</button>
        ) : (
          <>
            <button type="button" className={buttonClass()} onClick={onClose}>Cancel</button>
            <button type="button" className={buttonClass("primary")} onClick={() => void send()} disabled={busy || !teamId || !purpose.trim()}>Send invitation</button>
          </>
        )
      }
    >
      {sent ? (
        <p className="text-sm">{person.displayName} will see it in their notifications. It expires in 12 hours, and they join only if they accept.</p>
      ) : manageable.length === 0 ? (
        <Notice>You can invite people to teams you own or manage. {person.displayName} is already in all of yours, or you have none yet.</Notice>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Team">
            {(id) => (
              <Select id={id} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                {manageable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="What is it for?" hint="They see this with the invitation.">
            {(id, d) => <TextInput id={id} aria-describedby={d} value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} placeholder="For example: build the slides" />}
          </Field>
          {error ? <Notice tone="risk">{error}</Notice> : null}
        </div>
      )}
    </Modal>
  );
}
