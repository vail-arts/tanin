"use client";

import Link from "next/link";
import { useState } from "react";
import { effectiveInvitationStatus } from "@/core/domain/invitations";
import { formatDateTime, toMs } from "@/core/domain/time";
import type { Notification, WorkspaceSnapshot } from "@/core/domain/types";
import { resolveDeepLink } from "@/core/routes";
import type { WorkspaceAdapter } from "@/data/adapter";
import { buttonClass, Empty, Notice, PageHeader } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useMode } from "@/features/workspace/WorkspaceProvider";
import { CATEGORIES, type CategoryKey, categoryOf, unreadByCategory } from "./categories";

export function NotificationsView() {
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader title="Notifications" description="In-app only. TANIN does not send email or push notifications in this build." />
      <WorkspaceGate>{(ws, adapter) => <List ws={ws} adapter={adapter} />}</WorkspaceGate>
    </div>
  );
}

function List({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const mode = useMode();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [cat, setCat] = useState<CategoryKey>("all");
  const { run, error, busy } = useMutation();
  const mine = ws.notifications.filter((n) => n.recipientId === ws.currentUserId).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  const unread = mine.filter((n) => !n.readAt);
  const counts = unreadByCategory(mine);
  const inCat = cat === "all" ? mine : mine.filter((n) => categoryOf(n.eventType) === cat);
  const shown = unreadOnly ? inCat.filter((n) => !n.readAt) : inCat;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ws.timeZone }).format(new Date());
  const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: ws.timeZone }).format(new Date(iso));
  const groups = [
    { label: "Today", items: shown.filter((n) => dayOf(n.createdAt) === today) },
    { label: "Earlier", items: shown.filter((n) => dayOf(n.createdAt) !== today) },
  ].filter((g) => g.items.length);
  const markRead = (id: string) => run(() => adapter.update("notifications", id, { readAt: new Date().toISOString() }));
  const markAll = async () => {
    for (const n of unread) if (!(await markRead(n.id))) break;
  };

  if (mine.length === 0) return <Empty>You&apos;re all caught up.</Empty>;
  return (
    <div className="flex w-full min-w-0 max-w-3xl flex-col gap-4">
      <div role="tablist" aria-label="Categories" className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={cat === c.key}
            onClick={() => setCat(c.key)}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-[background-color,color,border-color,transform] active:scale-95 ${cat === c.key ? "border-ink bg-ink text-surface" : "border-dashed border-line hover:border-ink"}`}
          >
            {c.label}
            {counts[c.key] ? <span key={counts[c.key]} className={`tn-badge rounded-full px-1.5 font-mono text-[11px] tabular-nums ${cat === c.key ? "bg-surface text-ink" : "bg-ink text-surface"}`}>{counts[c.key]}<span className="sr-only"> unread</span></span> : null}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Show" className="flex rounded-full border border-line p-0.5">
          {([false, true] as const).map((v) => (
            <button key={String(v)} type="button" aria-pressed={unreadOnly === v} onClick={() => setUnreadOnly(v)} className={`min-h-8 rounded-full px-3 text-xs font-medium transition-colors ${unreadOnly === v ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>
              {v ? `Unread ${inCat.filter((n) => !n.readAt).length}` : `All ${inCat.length}`}
            </button>
          ))}
        </div>
        {unread.length ? (
          <button type="button" className={buttonClass("quiet", "sm")} disabled={busy} onClick={() => void markAll()}>Mark all as read</button>
        ) : null}
      </div>
      {error ? <Notice tone="risk">{error}</Notice> : null}
      {shown.length === 0 ? <Empty>{unreadOnly ? "No unread notifications here." : "Nothing in this category yet."}</Empty> : null}
      <div key={cat + String(unreadOnly)} className="tn-tab-in flex flex-col gap-5">
        {groups.map((g) => (
          <section key={g.label} aria-label={g.label}>
            <h2 className="mb-2 font-mono text-xs text-muted">{g.label}</h2>
            <ul className="flex flex-col gap-2">
              {g.items.map((n) => (
                <Item key={n.id} n={n} ws={ws} adapter={adapter} mode={mode} onRead={() => void markRead(n.id)} busy={busy} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const CAT_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<CategoryKey, string>;

function Item({ n, ws, adapter, mode, onRead, busy }: { n: Notification; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; mode: ReturnType<typeof useMode>; onRead: () => void; busy: boolean }) {
  const { run, error } = useMutation();
  const link = resolveDeepLink(mode, { type: "notification", id: n.id }, ws);
  const unread = !n.readAt;
  const invitation = n.eventType === "invitation_received" ? ws.invitations.find((i) => i.id === n.entityId) : undefined;
  const invStatus = invitation ? effectiveInvitationStatus(invitation, Date.now()) : null;
  const respond = async (response: "accepted" | "declined") => {
    if (await run(() => adapter.respondToInvitation(invitation!.id, response))) onRead();
  };
  return (
    <li className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4 transition-colors ${unread ? "border-ink" : "border-line"}`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          {unread ? <span className="mr-2 inline-block size-2 rounded-full bg-ink align-middle" aria-hidden="true" /> : null}
          <span className={unread ? "font-semibold" : ""}>{n.message}</span>
          <span className="sr-only">{unread ? " (unread)" : " (read)"}</span>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-muted">
          <span className="rounded-full border border-dashed border-line px-2 py-px font-sans">{CAT_LABEL[categoryOf(n.eventType)]}</span>
          <time dateTime={n.createdAt}>{formatDateTime(n.createdAt, ws.timeZone)}</time>
          {invitation && invStatus !== "pending" ? <span className="ml-2 font-sans">Invitation {invStatus}</span> : null}
        </p>
        {error ? <p className="mt-1 text-xs text-risk">{error}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {invitation && invStatus === "pending" ? (
          <>
            <button type="button" className={buttonClass("primary", "sm")} disabled={busy} onClick={() => void respond("accepted")}>Accept</button>
            <button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={() => void respond("declined")}>Decline</button>
          </>
        ) : link.ok ? (
          <Link href={link.href} className={buttonClass("secondary", "sm")} onClick={() => unread && onRead()}>Open</Link>
        ) : null}
        {unread ? <button type="button" className={buttonClass("quiet", "sm")} disabled={busy} onClick={onRead}>Mark as read</button> : null}
      </div>
    </li>
  );
}
