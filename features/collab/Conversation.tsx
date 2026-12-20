"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { messagesIn } from "@/core/domain/collab";
import { formatDate, formatTime, isSameLocalDay } from "@/core/domain/time";
import type { Message, MessageScope, WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { errorText } from "@/features/teams/TaskDialogs";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { Initials, Notice } from "@/features/workspace/ui";

const MAX = 2000;
/** Messages from one person within this gap share one name line. */
const GROUP_MS = 5 * 60_000;

/**
 * One conversation: a team chat, a task's comments or a direct thread. Reads go through messagesIn (members only).
 * Demo: sample people, nothing leaves the browser. Local: no shared backend, so nothing can be sent (said plainly).
 */
export function Conversation({
  ws,
  adapter,
  scope,
  scopeId,
  label,
  empty,
  compact = false,
}: {
  ws: WorkspaceSnapshot;
  adapter: WorkspaceAdapter;
  scope: MessageScope;
  scopeId: string;
  label: string;
  empty: string;
  compact?: boolean;
}) {
  const me = ws.currentUserId;
  const tz = ws.timeZone;
  const list = messagesIn(ws, scope, scopeId);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const logRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const firstIds = useRef<Set<string> | null>(null);
  if (firstIds.current === null) firstIds.current = new Set(list.map((m) => m.id));
  const nameOf = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Former member";
  const offline = ws.mode === "local";

  // Keep the newest message in view when one arrives.
  const lastId = list.at(-1)?.id;
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  // Opening a direct thread marks it read for me (my side only).
  const thread = scope === "direct" ? ws.directThreads.find((t) => t.id === scopeId) : undefined;
  const lastOther = [...list].reverse().find((m) => m.authorId !== me)?.createdAt;
  const seen = thread?.readAt[me];
  const pendingRead = useRef<string | null>(null);
  useEffect(() => {
    if (!thread || !lastOther || (seen && Date.parse(seen) >= Date.parse(lastOther))) return;
    const receipt = thread.id + ":" + lastOther;
    if (pendingRead.current === receipt) return;
    pendingRead.current = receipt;
    void adapter.update("directThreads", thread.id, { readAt: { ...thread.readAt, [me]: new Date().toISOString() } })
      .then(result => { if (!result.ok && pendingRead.current === receipt) pendingRead.current = null; });
  }, [thread, lastOther, seen, me, adapter]);

  const autosize = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    const res = await adapter.create("messages", { id: newId("msg"), scope, scopeId, authorId: me, body, createdAt: new Date().toISOString() });
    setSending(false);
    if (!res.ok) return setError(errorText(res.error));
    setDraft("");
    requestAnimationFrame(autosize);
  };

  return (
    <div className={`flex min-h-0 flex-col ${compact ? "" : "flex-1"}`}>
      <ol
        ref={logRef}
        role="log"
        aria-label={label}
        aria-live="polite"
        className={`flex flex-col overflow-y-auto overscroll-contain ${compact ? "max-h-72" : "min-h-48 flex-1"} gap-0.5 pr-1`}
      >
        {list.length === 0 ? <li className="py-6 text-center text-sm text-muted">{empty}</li> : null}
        {list.map((m, i) => {
          const prev = list[i - 1];
          const newDay = !prev || !isSameLocalDay(Date.parse(prev.createdAt), Date.parse(m.createdAt), tz);
          const grouped = !newDay && prev && prev.authorId === m.authorId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < GROUP_MS;
          return (
            <li key={m.id} className="contents">
              {newDay ? (
                <div className="my-2 flex items-center gap-3 text-xs text-muted" role="presentation">
                  <span className="h-px flex-1 bg-[linear-gradient(to_right,transparent,var(--tn-border))]" />
                  <span className="font-mono">{formatDate(m.createdAt, tz)}</span>
                  <span className="h-px flex-1 bg-[linear-gradient(to_left,transparent,var(--tn-border))]" />
                </div>
              ) : null}
              <MessageRow
                m={m}
                mine={m.authorId === me}
                grouped={Boolean(grouped)}
                fresh={!firstIds.current!.has(m.id)}
                author={nameOf(m.authorId)}
                time={formatTime(m.createdAt, tz)}
                editing={editing === m.id}
                onEdit={() => setEditing(m.id)}
                onCancel={() => setEditing(null)}
                onSave={async (body) => {
                  const res = await adapter.update("messages", m.id, { body, editedAt: new Date().toISOString() });
                  if (!res.ok) return setError(errorText(res.error));
                  setEditing(null);
                }}
                onRemove={async () => {
                  const res = await adapter.update("messages", m.id, { body: "", deletedAt: new Date().toISOString() });
                  if (!res.ok) setError(errorText(res.error));
                }}
              />
            </li>
          );
        })}
      </ol>
      {error ? <div className="mt-2"><Notice tone="risk">{error}</Notice></div> : null}
      {offline ? (
        <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
          This team is saved in this browser only. Create a team with sharing enabled to send messages.
        </p>
      ) : (
        <form
          className="mt-3 flex items-end gap-2 rounded-2xl border border-line bg-surface p-1.5 transition-[border-color,box-shadow] focus-within:border-ink focus-within:shadow-hard"
          onSubmit={(e) => (e.preventDefault(), void send())}
        >
          <label className="sr-only" htmlFor={`compose-${scope}-${scopeId}`}>Message</label>
          <textarea
            ref={inputRef}
            id={`compose-${scope}-${scopeId}`}
            rows={1}
            maxLength={MAX}
            value={draft}
            placeholder={scope === "task" ? "Add a comment" : "Write a message"}
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:outline-none"
            onChange={(e) => (setDraft(e.target.value), autosize())}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) (e.preventDefault(), void send());
            }}
          />
          {draft.length > MAX - 200 ? <span className="pb-2 font-mono text-[11px] text-muted">{MAX - draft.length}</span> : null}
          <button type="submit" disabled={!draft.trim() || sending} className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-ink text-surface transition-opacity disabled:opacity-30" aria-label="Send">
            <Icon name="send" className="size-4" />
          </button>
        </form>
      )}
      {ws.mode === "demo" && !compact ? <p className="mt-2 text-xs text-muted">Sample conversation. What you post stays in this browser and nobody receives it.</p> : null}
    </div>
  );
}

function MessageRow({
  m,
  mine,
  grouped,
  fresh,
  author,
  time,
  editing,
  onEdit,
  onCancel,
  onSave,
  onRemove,
}: {
  m: Message;
  mine: boolean;
  grouped: boolean;
  fresh: boolean;
  author: string;
  time: string;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (body: string) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(m.body);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className={`group/msg flex gap-2.5 rounded-xl px-1.5 ${grouped ? "pt-0.5" : "pt-2"} pb-0.5 hover:bg-silver-soft/50 ${fresh ? "tn-msg-in" : ""}`}>
      <div className="w-7 shrink-0">{grouped ? null : <Initials name={author} className="size-7 text-[10px]" />}</div>
      <div className="min-w-0 flex-1">
        {grouped ? null : (
          <p className="flex items-baseline gap-2 text-sm">
            <span className="font-semibold">{mine ? "You" : author}</span>
            <time dateTime={m.createdAt} className="font-mono text-[11px] text-muted">{time}</time>
          </p>
        )}
        {m.deletedAt ? (
          <p className="text-sm italic text-muted">Message removed</p>
        ) : editing ? (
          <form className="mt-1 flex flex-col gap-1.5" onSubmit={(e) => (e.preventDefault(), text.trim() && onSave(text.trim()))}>
            <label className="sr-only" htmlFor={`edit-${m.id}`}>Edit message</label>
            <textarea id={`edit-${m.id}`} value={text} maxLength={MAX} rows={2} className="w-full resize-y rounded-2xl border border-ink bg-surface px-2 py-1.5 text-sm" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onCancel()} autoFocus />
            <span className="flex gap-2 text-xs">
              <button type="submit" className="font-medium underline underline-offset-4">Save</button>
              <button type="button" className="text-muted underline underline-offset-4" onClick={onCancel}>Cancel</button>
            </span>
          </form>
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
            {m.body}
            {m.editedAt ? <span className="ml-1.5 text-[11px] text-muted">(edited)</span> : null}
          </p>
        )}
      </div>
      {mine && !m.deletedAt && !editing ? (
        <div className="flex shrink-0 items-start gap-0.5 pt-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100">
          {confirm ? (
            <>
              <button type="button" className="rounded-xl px-1.5 text-xs font-medium text-risk underline underline-offset-4" onClick={onRemove}>Remove</button>
              <button type="button" className="rounded-xl px-1.5 text-xs text-muted underline underline-offset-4" onClick={() => setConfirm(false)}>Keep</button>
            </>
          ) : (
            <>
              <button type="button" className="grid size-7 place-items-center rounded-xl text-muted hover:text-ink" aria-label="Edit message" onClick={() => (setText(m.body), onEdit())}>
                <Icon name="edit" className="size-3.5" />
              </button>
              <button type="button" className="grid size-7 place-items-center rounded-xl text-muted hover:text-risk" aria-label="Remove message" onClick={() => setConfirm(true)}>
                <Icon name="trash" className="size-3.5" />
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
