"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { canMessage, directThreadsFor, threadIdFor } from "@/core/domain/collab";
import { formatDate, formatTime, isSameLocalDay } from "@/core/domain/time";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { errorText } from "@/features/teams/TaskDialogs";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Empty, Initials, Notice, PageHeader } from "@/features/workspace/ui";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useRoute } from "@/features/workspace/WorkspaceProvider";
import { Conversation } from "./Conversation";

export function MessagesView() {
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <WorkspaceGate>{(ws, adapter) => <Messages ws={ws} adapter={adapter} />}</WorkspaceGate>
    </div>
  );
}

function Messages({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const route = useRoute();
  const router = useRouter();
  const params = useSearchParams();
  const selected = params?.get("thread") ?? null;
  const to = params?.get("to") ?? null;
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threads = directThreadsFor(ws);
  const open = threads.find((t) => t.thread.id === selected) ?? null;
  const go = (id: string | null) => router.replace(`${route("messages")}${id ? `?thread=${encodeURIComponent(id)}` : ""}`, { scroll: false });
  const tz = ws.timeZone;
  const now = Date.now();

  const startWith = async (profileId: string) => {
    setError(null);
    if (!canMessage(ws, profileId)) return setError("Choose someone from a shared team or classroom.");
    const existing = threads.find(t => t.other?.id === profileId);
    const id = existing?.thread.id ?? threadIdFor(ws.currentUserId, profileId);
    if (!existing) {
      const ids = [ws.currentUserId, profileId].sort() as [string, string];
      const res = await adapter.create("directThreads", { id, memberIds: ids, createdAt: new Date().toISOString(), readAt: {} });
      if (!res.ok) return setError(errorText(res.error));
    }
    setPicking(false);
    go(id);
  };

  // People view links here with ?to=<profile>; open (or start) that conversation once.
  useEffect(() => {
    if (to && ws.mode !== "local") void startWith(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to]);

  if (ws.mode === "local") {
    return (
      <>
        <PageHeader title="Messages" />
        <Notice>
          Direct messages need the shared backend, so they can reach a real person. This workspace is saved in this browser only, so there is nobody to message yet. See README, section Backend, to set it up. The demo has sample conversations to try.
        </Notice>
      </>
    );
  }

  const people = ws.profiles.filter((p) => canMessage(ws, p.id)).sort((a, b) => a.displayName.localeCompare(b.displayName));
  const when = (iso: string) => (isSameLocalDay(Date.parse(iso), now, tz) ? formatTime(iso, tz) : formatDate(iso, tz, { weekday: undefined }));

  return (
    <>
      <PageHeader
        title="Messages"
        description="One-to-one conversations with people in your teams and class. Only the two of you can read them."
        actions={<button type="button" className={buttonClass("primary")} onClick={() => setPicking((p) => !p)} aria-expanded={picking}><Icon name="plus" className="size-4" /> New message</button>}
      />
      {error ? <div className="mb-4"><Notice tone="risk">{error}</Notice></div> : null}
      {picking ? (
        <div className="tn-pop mb-4 rounded-2xl border border-ink bg-surface p-3 shadow-hard">
          <p className="mb-2 text-sm font-medium">Message someone from your teams or class</p>
          <ul className="flex flex-wrap gap-2">
            {people.map((p) => (
              <li key={p.id}>
                <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm hover:border-ink" onClick={() => void startWith(p.id)}>
                  <Initials name={p.displayName} className="size-7 text-[10px]" /> {p.displayName}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="grid h-[max(22rem,calc(100dvh-21rem))] grid-cols-1 md:h-[max(28rem,calc(100dvh-15rem))] overflow-hidden rounded-2xl border border-line bg-surface md:grid-cols-[17rem_minmax(0,1fr)]">
        <nav aria-label="Conversations" className={`min-h-0 overflow-y-auto border-line md:border-r ${open ? "hidden md:block" : ""}`}>
          {threads.length === 0 ? (
            <div className="p-4"><Empty>No conversations yet.</Empty></div>
          ) : (
            <ul className="flex flex-col p-1.5">
              {threads.map(({ thread, other, last, unread }) => (
                <li key={thread.id}>
                  <button type="button" aria-current={open?.thread.id === thread.id} onClick={() => go(thread.id)} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left ${open?.thread.id === thread.id ? "bg-silver-soft" : "hover:bg-silver-soft/60"}`}>
                    <Initials name={other?.displayName ?? "?"} className="size-9 text-xs" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-sm ${unread ? "font-semibold" : "font-medium"}`}>{other?.displayName ?? "Former member"}</span>
                        {last ? <span className="shrink-0 font-mono text-[11px] text-muted">{when(last.createdAt)}</span> : null}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className={`truncate text-xs ${unread ? "text-ink" : "text-muted"}`}>{last ? (last.deletedAt ? "Message removed" : `${last.authorId === ws.currentUserId ? "You: " : ""}${last.body}`) : "No messages yet"}</span>
                        {unread ? <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-ink px-1.5 font-mono text-[10px] text-surface" aria-label={`${unread} unread`}>{unread}</span> : null}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>
        <section aria-label={open ? `Conversation with ${open.other?.displayName ?? "former member"}` : "Conversation"} className={`flex min-h-0 flex-col p-4 ${open ? "" : "hidden md:flex"}`}>
          {open ? (
            <>
              <header className="mb-3 flex items-center gap-3 border-b border-dashed border-line pb-3">
                <button type="button" className="inline-flex size-9 items-center justify-center rounded-2xl border border-line md:hidden" onClick={() => go(null)} aria-label="Back to conversations">
                  <Icon name="chevronLeft" className="size-4" />
                </button>
                <Initials name={open.other?.displayName ?? "?"} className="size-9 text-xs" />
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{open.other?.displayName ?? "Former member"}</h2>
                  <p className="text-xs text-muted">Private to the two of you</p>
                </div>
              </header>
              <Conversation key={open.thread.id} ws={ws} adapter={adapter} scope="direct" scopeId={open.thread.id} label={`Messages with ${open.other?.displayName ?? "former member"}`} empty="No messages yet. Say hello." />
            </>
          ) : (
            <div className="m-auto max-w-xs text-center text-sm text-muted">
              <Icon name="chat" className="mx-auto mb-2 size-6" />
              Pick a conversation, or start one with someone from your <Link className="underline underline-offset-4" href={route("people")}>class</Link>.
            </div>
          )}
        </section>
      </div>
    </>
  );
}
