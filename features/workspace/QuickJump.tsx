"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AppMode, WorkspaceSnapshot } from "@/core/domain/types";
import { routeFor } from "@/core/routes";
import { createPortal } from "react-dom";
import { buttonClass } from "./ui";
import { Icon } from "./Icon";

/**
 * Quick jump (Ctrl/⌘K) and an optional first-visit tour. Both only point at screens that exist:
 * nothing here creates data or pretends a feature works.
 */
type Entry = { label: string; hint: string; href: string; keywords?: string };

function entries(ws: WorkspaceSnapshot | null, mode: AppMode): Entry[] {
  const r = (s: Parameters<typeof routeFor>[1], id?: string) => routeFor(mode, s, id);
  const list: Entry[] = [
    { label: "Home desk", hint: "Widgets you arranged", href: r("home"), keywords: "dashboard widgets" },
    { label: "Planner", hint: "Tasks, exams, chapters, your week", href: r("planner"), keywords: "tasks schedule exams chapters free time" },
    { label: "Teams", hint: "Projects and workload balance", href: r("teams"), keywords: "workload balance projects" },
    { label: "Calendar", hint: "Classes, exams and deadlines", href: r("calendar"), keywords: "schedule dates" },
    { label: "People", hint: "Classmates and their skills", href: r("people"), keywords: "skills classmates" },
    { label: "Messages", hint: "Direct messages", href: r("messages"), keywords: "chat dm" },
    { label: "Notifications", hint: "Invitations, reminders, class updates", href: r("notifications"), keywords: "alerts invitations" },
    { label: "Opportunities", hint: "Competitions and events", href: r("opportunities"), keywords: "more hackathons" },
    { label: "Settings", hint: "Theme, BOPS, your profile", href: r("settings"), keywords: "dark mode theme bops" },
  ];
  if (ws) {
    const mine = new Set(ws.teamMembers.filter((m) => m.profileId === ws.currentUserId).map((m) => m.teamId));
    for (const t of ws.teams.filter((t) => mine.has(t.id))) {
      list.push({ label: t.name, hint: "Team space: chat, shared notes, ideas", href: r("team", t.id), keywords: "team notes ideas chat" });
    }
    const cls = ws.classroomMembers.find((m) => m.profileId === ws.currentUserId);
    if (cls) list.push({ label: "Classroom", hint: "Announcements from your class", href: r("classroom", cls.classroomId), keywords: "announcements class" });
  }
  return list;
}

const TOUR_KEY = "tanin:tour:v1";
const TOUR: { title: string; body: string; section: "home" | "planner" | "teams" | "calendar" | "messages" | "notifications" }[] = [
  { title: "Your desk", body: "Drag widgets by their handle, resize from the corner, and add more from the widget library.", section: "home" },
  { title: "Planner", body: "Tasks, exams and chapters. Add the hours you can give to projects in Your week.", section: "planner" },
  { title: "Teams", body: "Open a team to see who is overloaded and preview a fairer split before anything changes.", section: "teams" },
  { title: "Calendar", body: "Class dates, exams and deadlines in one view. Tentative dates are outlined.", section: "calendar" },
  { title: "Messages", body: "Direct messages with teammates. Team chat, notes and ideas live inside each team.", section: "messages" },
  { title: "Notifications", body: "Filter by invitations, teams, messages, class or reminders, and act on them in place.", section: "notifications" },
];

export function QuickJump({ ws, mode }: { ws: WorkspaceSnapshot | null; mode: AppMode }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [tour, setTour] = useState<number | null>(null);
  const [offer, setOffer] = useState(false);
  const all = useMemo(() => entries(ws, mode), [ws, mode]);
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? all.filter((e) => `${e.label} ${e.hint} ${e.keywords ?? ""}`.toLowerCase().includes(t)) : all;
  }, [all, q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const d = ref.current;
        if (d?.open) d.close();
        else (setQ(""), setSel(0), d?.showModal());
      }
    };
    window.addEventListener("keydown", onKey);
    try {
      if (!localStorage.getItem(TOUR_KEY)) setOffer(true);
    } catch {
      // storage blocked: never offer
    }
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    ref.current?.close();
    router.push(href);
  };
  const endTour = () => {
    setTour(null);
    setOffer(false);
    try {
      localStorage.setItem(TOUR_KEY, "done");
    } catch {
      // ignore
    }
  };
  const startTour = () => {
    setOffer(false);
    setTour(0);
    router.push(routeFor(mode, TOUR[0]!.section));
  };
  const step = tour === null ? null : TOUR[tour]!;

  return (
    <>
      <button type="button" onClick={() => (setQ(""), setSel(0), ref.current?.showModal())} className="hidden min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm text-muted transition-colors hover:border-ink hover:text-ink lg:inline-flex" aria-keyshortcuts="Control+K Meta+K">
        <Icon name="search" className="size-4" />
        Jump to
        <kbd className="rounded-md border border-line px-1 font-mono text-[11px]">Ctrl K</kbd>
      </button>
      <button type="button" onClick={() => (setQ(""), setSel(0), ref.current?.showModal())} className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-surface lg:hidden">
        <Icon name="search" className="size-4" />
        <span className="sr-only">Jump to</span>
      </button>

      {offer && tour === null ? (
        <span className="tn-fade-up hidden items-center rounded-xl border border-line bg-surface text-ink transition-[border-color,box-shadow] hover:border-ink hover:shadow-hard focus-within:border-ink xl:inline-flex">
          <button type="button" className="min-h-10 rounded-l-xl px-3 text-sm font-medium transition-colors hover:bg-ink hover:text-surface" onClick={startTour}>New here? Take the tour</button>
          <button type="button" aria-label="Hide the tour offer" className="grid size-10 place-items-center rounded-r-xl border-l border-line text-muted transition-colors hover:bg-ink hover:text-surface" onClick={endTour}><Icon name="close" className="size-3.5" /></button>
        </span>
      ) : null}

      <dialog ref={ref} aria-label="Jump to" className="mx-auto mt-[12vh] w-[min(34rem,92vw)] rounded-[22px] border border-ink bg-surface p-0 text-ink shadow-hard-lg backdrop:bg-black/30" onClose={() => setQ("")}>
        <div className="flex items-center gap-2 border-b border-dashed border-line px-4">
          <Icon name="search" className="size-4 text-muted" />
          <label htmlFor="qj-input" className="sr-only">Search screens</label>
          <input
            id="qj-input"
            autoFocus
            value={q}
            maxLength={60}
            onChange={(e) => (setQ(e.target.value), setSel(0))}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(found.length - 1, s + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
              if (e.key === "Enter" && found[sel]) (e.preventDefault(), go(found[sel]!.href));
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="qj-list"
            aria-activedescendant={found[sel] ? `qj-${sel}` : undefined}
            placeholder="Planner, a team, messages…"
            className="min-h-12 flex-1 bg-transparent text-sm focus:outline-none focus-visible:outline-none"
          />
        </div>
        <ul id="qj-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
          {found.map((e, i) => (
            <li key={e.href} id={`qj-${i}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(e.href)} className={`flex cursor-pointer items-baseline justify-between gap-3 rounded-xl px-3 py-2.5 text-sm ${i === sel ? "bg-ink text-surface" : ""}`}>
              <span className="font-medium">{e.label}</span>
              <span className={`truncate text-xs ${i === sel ? "text-surface/70" : "text-muted"}`}>{e.hint}</span>
            </li>
          ))}
          {found.length === 0 ? <li className="px-3 py-4 text-sm text-muted">No screen matches “{q.trim()}”.</li> : null}
        </ul>
        <div className="flex items-center justify-between border-t border-dashed border-line px-4 py-2 text-xs text-muted">
          <span>Enter to open, Esc to close</span>
          <button type="button" className="underline underline-offset-4 hover:text-ink" onClick={() => (ref.current?.close(), startTour())}>Take the tour</button>
        </div>
      </dialog>

      {/* The blurred sticky header would otherwise position this fixed card relative to itself. */}
      {step ? createPortal(
        <div role="dialog" aria-label={`Tour: ${step.title}`} key={tour} className="tn-bubble fixed bottom-24 left-1/2 z-50 max-h-[calc(100dvh-7rem)] w-[min(26rem,92vw)] -translate-x-1/2 overflow-y-auto rounded-[22px] border border-ink bg-surface p-4 text-ink shadow-hard-lg md:bottom-6 md:max-h-[calc(100dvh-3rem)]" style={{ ["--ox" as string]: "50%", ["--oy" as string]: "100%" }}>
          <p className="font-mono text-xs text-muted">{tour! + 1} of {TOUR.length}</p>
          <h2 className="mt-1 text-base font-semibold">{step.title}</h2>
          <p className="mt-1 text-sm text-muted">{step.body}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={buttonClass("quiet", "sm")} onClick={endTour}>End tour</button>
            <div className="flex gap-2">
              {tour! > 0 ? <button type="button" className={buttonClass("secondary", "sm")} onClick={() => (setTour(tour! - 1), router.push(routeFor(mode, TOUR[tour! - 1]!.section)))}>Back</button> : null}
              {tour! < TOUR.length - 1 ? (
                <button type="button" className={buttonClass("primary", "sm")} onClick={() => (setTour(tour! + 1), router.push(routeFor(mode, TOUR[tour! + 1]!.section)))}>Next</button>
              ) : (
                <button type="button" className={buttonClass("primary", "sm")} onClick={endTour}>Done</button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
