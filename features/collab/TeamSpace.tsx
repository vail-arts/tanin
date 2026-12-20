"use client";

import { useEffect, useRef, useState } from "react";
import { ideasFor, teamNotesFor } from "@/core/domain/collab";
import { canPlanTeam } from "@/core/domain/permissions";
import { formatDateTime } from "@/core/domain/time";
import type { Idea, TeamNote, WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { errorText } from "@/features/teams/TaskDialogs";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { buttonClass, Empty, Notice, Status } from "@/features/workspace/ui";
import { Conversation } from "./Conversation";

type Tab = "chat" | "notes" | "ideas";
const TABS: { key: Tab; label: string; icon: "chat" | "note" | "idea" }[] = [
  { key: "chat", label: "Chat", icon: "chat" },
  { key: "notes", label: "Shared notes", icon: "note" },
  { key: "ideas", label: "Ideas", icon: "idea" },
];

/** The team's shared space: chat, notes everyone can edit, and ideas to vote on. Members only. */
export function TeamSpace({ ws, adapter, teamId }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; teamId: string }) {
  const [tab, setTab] = useState<Tab>("chat");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const counts: Record<Tab, number> = {
    chat: ws.messages.filter((m) => m.scope === "team" && m.scopeId === teamId && !m.deletedAt).length,
    notes: teamNotesFor(ws, teamId).length,
    ideas: ideasFor(ws, teamId).filter((i) => i.status === "open").length,
  };
  const move = (d: number) => {
    const i = (TABS.findIndex((t) => t.key === tab) + d + TABS.length) % TABS.length;
    setTab(TABS[i]!.key);
    tabRefs.current[i]?.focus();
  };
  return (
    <section aria-labelledby="team-space-h" className="rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line px-4 pt-3">
        <h2 id="team-space-h" className="pb-3 font-semibold">Team space</h2>
        <div role="tablist" aria-label="Team space" className="flex gap-1" onKeyDown={(e) => (e.key === "ArrowRight" ? move(1) : e.key === "ArrowLeft" ? move(-1) : null)}>
          {TABS.map((t, i) => (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              type="button"
              id={`ts-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`ts-panel-${t.key}`}
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => setTab(t.key)}
              className={`relative -mb-px inline-flex min-h-10 items-center gap-1.5 rounded-t-lg border border-b-0 px-3 text-sm transition-colors ${tab === t.key ? "border-line bg-surface font-medium" : "border-transparent text-muted hover:text-ink"}`}
            >
              <Icon name={t.icon} className="size-4" />
              {t.label}
              {counts[t.key] ? <span className="font-mono text-[11px] text-muted">{counts[t.key]}</span> : null}
              {tab === t.key ? <span aria-hidden="true" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink" /> : null}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" id={`ts-panel-${tab}`} aria-labelledby={`ts-tab-${tab}`} className="tn-tab-in p-4" key={tab}>
        {tab === "chat" ? (
          <div className="flex h-[26rem] flex-col">
            <Conversation ws={ws} adapter={adapter} scope="team" scopeId={teamId} label="Team chat" empty="No messages yet. Say hello to your team." />
          </div>
        ) : tab === "notes" ? (
          <SharedNotes ws={ws} adapter={adapter} teamId={teamId} />
        ) : (
          <Ideas ws={ws} adapter={adapter} teamId={teamId} />
        )}
      </div>
    </section>
  );
}

function SharedNotes({ ws, adapter, teamId }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; teamId: string }) {
  const notes = teamNotesFor(ws, teamId);
  const [openId, setOpenId] = useState<string | null>(notes[0]?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const open = notes.find((n) => n.id === openId) ?? notes[0];
  const create = async () => {
    const t = new Date().toISOString();
    const id = newId("tnote");
    const res = await adapter.create("teamNotes", { id, teamId, title: "Untitled note", body: "", createdById: ws.currentUserId, updatedById: ws.currentUserId, createdAt: t, updatedAt: t });
    if (!res.ok) return setError(errorText(res.error));
    setOpenId(id);
  };
  return (
    <div className="grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <button type="button" className={`${buttonClass("secondary", "sm")} mb-1 justify-center`} onClick={() => void create()}>
          <Icon name="plus" className="size-4" /> New note
        </button>
        {notes.map((n) => (
          <button key={n.id} type="button" aria-current={open?.id === n.id} onClick={() => setOpenId(n.id)} className={`rounded-xl border px-2.5 py-2 text-left text-sm ${open?.id === n.id ? "border-ink bg-surface shadow-hard" : "border-transparent hover:border-line"}`}>
            <span className="block truncate font-medium">{n.title}</span>
            <span className="block truncate text-xs text-muted">{formatDateTime(n.updatedAt, ws.timeZone)}</span>
          </button>
        ))}
      </div>
      {error ? <Notice tone="risk">{error}</Notice> : null}
      {open ? <NoteEditor key={open.id} ws={ws} adapter={adapter} note={open} onError={setError} /> : <Empty>No shared notes yet. Notes here can be edited by everyone in the team.</Empty>}
    </div>
  );
}

/** Saves as you type (debounced). Each save records who edited it last. */
function NoteEditor({ ws, adapter, note, onError }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; note: TeamNote; onError: (e: string | null) => void }) {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [state, setState] = useState<"saved" | "saving" | "dirty">("saved");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title, body });
  latest.current = { title, body };
  const savedAt = useRef(note.updatedAt);
  const saving = useRef(false);
  const queued = useRef(false);

  // Follow edits arriving from teammates without replacing a local draft or rolling back a just-saved edit.
  useEffect(() => {
    if (state !== "saved" || Date.parse(note.updatedAt) <= Date.parse(savedAt.current)) return;
    savedAt.current = note.updatedAt;
    setTitle(note.title);
    setBody(note.body);
  }, [note.updatedAt, note.title, note.body, state]);

  const save = async () => {
    if (saving.current) {
      queued.current = true;
      return;
    }
    const { title: t, body: b } = latest.current;
    if (!t.trim()) return;
    saving.current = true;
    setState("saving");
    const res = await adapter.update("teamNotes", note.id, { title: t.trim(), body: b, updatedById: ws.currentUserId, updatedAt: new Date().toISOString() });
    saving.current = false;
    if (!res.ok) {
      onError(errorText(res.error));
      setState("dirty");
    } else {
      savedAt.current = res.value.updatedAt;
      onError(null);
      if (latest.current.title === t && latest.current.body === b) setState("saved");
    }
    if (queued.current) {
      queued.current = false;
      void save();
    }
  };
  const schedule = () => {
    setState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void save(); }, 700);
  };
  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
      void save();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const editor = ws.profiles.find((p) => p.id === note.updatedById)?.displayName ?? "a former member";
  return (
    <div className="min-w-0">
      <label className="sr-only" htmlFor={`note-title-${note.id}`}>Title</label>
      <input id={`note-title-${note.id}`} value={title} maxLength={160} onChange={(e) => (setTitle(e.target.value), schedule())} className="w-full bg-transparent text-lg font-semibold outline-none" />
      <p className="mb-2 text-xs text-muted" aria-live="polite">
        {state === "saving" ? "Saving…" : state === "dirty" ? "Editing" : `Last edited by ${note.updatedById === ws.currentUserId ? "you" : editor}, ${formatDateTime(note.updatedAt, ws.timeZone)}`}
      </p>
      <label className="sr-only" htmlFor={`note-body-${note.id}`}>Note</label>
      <textarea id={`note-body-${note.id}`} value={body} maxLength={10_000} onChange={(e) => (setBody(e.target.value), schedule())} rows={10} className="tn-ruled w-full resize-y rounded-xl border border-dashed border-line bg-surface px-3 text-sm outline-none focus:border-ink" />
    </div>
  );
}

function Ideas({ ws, adapter, teamId }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; teamId: string }) {
  const me = ws.currentUserId;
  const ideas = ideasFor(ws, teamId);
  const manage = canPlanTeam(ws, teamId);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const run = async (p: Promise<{ ok: boolean; error?: Parameters<typeof errorText>[0] }>) => {
    const res = await p;
    if (!res.ok && res.error) setError(errorText(res.error));
    else setError(null);
    return res.ok;
  };
  const add = async () => {
    if (!title.trim()) return;
    const ok = await run(adapter.create("ideas", { id: newId("idea"), teamId, authorId: me, title: title.trim(), ...(detail.trim() ? { detail: detail.trim() } : {}), status: "open", votes: [], createdAt: new Date().toISOString() }));
    if (ok) (setTitle(""), setDetail(""));
  };
  const vote = (i: Idea) => run(adapter.update("ideas", i.id, { votes: i.votes.includes(me) ? i.votes.filter((v) => v !== me) : [...i.votes, me] }));
  const status = (i: Idea, s: Idea["status"]) => run(adapter.update("ideas", i.id, { status: s }));
  const nameOf = (id: string) => (id === me ? "You" : ws.profiles.find((p) => p.id === id)?.displayName ?? "Former member");
  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-2 rounded-2xl border border-dashed border-line p-3" onSubmit={(e) => (e.preventDefault(), void add())}>
        <label htmlFor="idea-title" className="text-sm font-medium">Share an idea</label>
        <input id="idea-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="One line the team can vote on" className="min-h-10 rounded-2xl border border-line bg-surface px-3 text-sm focus:border-ink" />
        <label htmlFor="idea-detail" className="sr-only">Details (optional)</label>
        <textarea id="idea-detail" value={detail} maxLength={1000} onChange={(e) => setDetail(e.target.value)} rows={2} placeholder="Details (optional)" className="resize-y rounded-2xl border border-line bg-surface px-3 py-2 text-sm focus:border-ink" />
        <button type="submit" disabled={!title.trim()} className={`${buttonClass("primary", "sm")} self-start`}>Share idea</button>
      </form>
      {error ? <Notice tone="risk">{error}</Notice> : null}
      {ideas.length === 0 ? <Empty>No ideas yet.</Empty> : (
        <ul className="flex flex-col gap-2">
          {ideas.map((i) => {
            const voted = i.votes.includes(me);
            return (
              <li key={i.id} className={`flex gap-3 rounded-2xl border p-3 ${i.status === "adopted" ? "border-ink" : "border-line"} ${i.status === "parked" ? "opacity-60" : ""}`}>
                <button type="button" aria-pressed={voted} aria-label={`${voted ? "Remove your vote for" : "Vote for"} ${i.title}`} onClick={() => void vote(i)} className={`flex w-11 shrink-0 flex-col items-center justify-center rounded-xl border py-1 font-mono text-sm transition-[transform,background-color] active:scale-95 ${voted ? "border-ink bg-ink text-surface" : "border-line hover:border-ink"}`}>
                  <Icon name="chevronUp" className="size-4" />
                  {i.votes.length}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {i.title}
                    {i.status === "adopted" ? <Status tone="success" icon="check">Adopted</Status> : i.status === "parked" ? <Status tone="neutral">Parked</Status> : null}
                  </p>
                  {i.detail ? <p className="mt-0.5 text-sm text-muted">{i.detail}</p> : null}
                  <p className="mt-1 text-xs text-muted">{nameOf(i.authorId)}, {formatDateTime(i.createdAt, ws.timeZone)}</p>
                  {manage ? (
                    <p className="mt-2 flex flex-wrap gap-1">
                      {i.status !== "adopted" ? <button type="button" className={buttonClass("secondary", "sm")} onClick={() => void status(i, "adopted")}>Adopt</button> : null}
                      {i.status !== "parked" ? <button type="button" className={buttonClass("quiet", "sm")} onClick={() => void status(i, "parked")}>Park</button> : null}
                      {i.status !== "open" ? <button type="button" className={buttonClass("quiet", "sm")} onClick={() => void status(i, "open")}>Reopen</button> : null}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!manage ? <p className="text-xs text-muted">Anyone in the team can share and vote. The owner or a manager adopts or parks ideas.</p> : null}
    </div>
  );
}
