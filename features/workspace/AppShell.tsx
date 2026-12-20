"use client";

import { switchSpace } from "@/data/live/sharing";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AppMode, WorkspaceSnapshot } from "@/core/domain/types";
import { NAV_ITEMS, routeFor, SETTINGS_NAV, type NavItem } from "@/core/routes";
import { Bops } from "@/features/bops/Bops";
import { WidgetLibrary } from "@/features/home/WidgetLibrary";
import { unreadDirectCount } from "@/core/domain/collab";
import { Icon } from "./Icon";
import { NavIndicator } from "./NavIndicator";
import { Initials, Wordmark } from "./ui";
import { useMode, useWorkspaceState } from "./WorkspaceProvider";
import { QuickJump } from "./QuickJump";

const SIDEBAR_KEY = "tanin:sidebar:v1";

function hrefFor(item: NavItem, ws: WorkspaceSnapshot | null, mode: AppMode): string | null {
  if (item.section === "classroom") {
    if (!ws) return null;
    const membership = ws.classroomMembers.find((m) => m.profileId === ws.currentUserId);
    return membership ? routeFor(mode, "classroom", membership.classroomId) : null;
  }
  return routeFor(mode, item.section);
}

function isActive(pathname: string, href: string | null, item: NavItem): boolean {
  if (!href) return false;
  if (item.section === "home") return pathname === href;
  if (item.section === "classroom") return pathname.includes("/classroom/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  ws,
  pathname,
  collapsed,
  onNavigate,
  slider = false,
}: {
  item: NavItem;
  ws: WorkspaceSnapshot | null;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
  /** A shared NavIndicator draws the active box. */
  slider?: boolean;
}) {
  const mode = useMode();
  const href = hrefFor(item, ws, mode);
  const active = isActive(pathname, href, item);
  const cls = `relative z-[1] flex min-h-10 items-center gap-3 rounded-xl border px-2.5 text-sm transition-[box-shadow,border-color] duration-150 ${
    active ? (slider ? "border-transparent font-medium" : "border-ink bg-surface font-medium shadow-hard") : "border-transparent text-ink hover:border-line"
  } ${collapsed ? "justify-center px-0" : ""}`;
  const label = collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>;
  if (!href) {
    return (
      <span className={`${cls} text-muted`} aria-disabled="true" title={collapsed ? item.label : undefined}>
        <Icon name={item.icon} />
        {label}
      </span>
    );
  }
  const unread = item.section === "messages" && ws && ws.mode !== "local" ? unreadDirectCount(ws) : 0;
  return (
    <Link href={href} className={cls} aria-current={active ? "page" : undefined} title={collapsed ? item.label : undefined} onClick={onNavigate}>
      <Icon name={item.icon} />
      {label}
      {unread ? (
        <span key={unread} className={`tn-badge grid min-w-5 place-items-center rounded-full bg-ink px-1 font-mono text-[10px] text-surface ${collapsed ? "absolute right-1 top-1" : "ml-auto"}`}>
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}

function ProfileButton({ ws, collapsed, onNavigate }: { ws: WorkspaceSnapshot | null; collapsed: boolean; onNavigate?: () => void }) {
  const mode = useMode();
  const me = ws?.profiles.find((p) => p.id === ws.currentUserId);
  if (!me) return <div className="h-12" aria-hidden="true" />;
  const detail = [me.classLevel ? `Class ${me.classLevel}` : null, me.stream, me.section ? `Section ${me.section}` : null].filter(Boolean).join(", ");
  return (
    <Link
      href={`${routeFor(mode, "settings")}#profile`}
      onClick={onNavigate}
      className={`flex min-h-12 items-center gap-2.5 rounded-xl border border-transparent px-1.5 hover:border-line ${collapsed ? "justify-center" : ""}`}
      title={collapsed ? `${me.displayName} profile` : undefined}
    >
      <Initials name={me.displayName} />
      {collapsed ? (
        <span className="sr-only">{me.displayName} profile</span>
      ) : (
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{me.displayName}</span>
          <span className="block truncate text-xs text-muted">{detail}</span>
        </span>
      )}
    </Link>
  );
}

function unreadCount(ws: WorkspaceSnapshot | null): number {
  return ws ? ws.notifications.filter((n) => n.recipientId === ws.currentUserId && !n.readAt).length : 0;
}

function NotificationsLink({ ws }: { ws: WorkspaceSnapshot | null }) {
  const mode = useMode();
  const count = unreadCount(ws);
  return (
    <Link
      href={routeFor(mode, "notifications")}
      className="relative inline-flex size-10 items-center justify-center rounded-xl border border-line bg-surface hover:border-ink"
    >
      <Icon name="bell" />
      <span className="sr-only">{count > 0 ? `Notifications, ${count} unread` : "Notifications"}</span>
      {count > 0 ? (
        <span key={count} aria-hidden="true" className="tn-badge absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-ink px-1 text-center font-mono text-[11px] leading-5 text-surface">
          {count}
        </span>
      ) : null}
    </Link>
  );
}

function DemoLabel({ persistence }: { persistence: "local" | "memory" | "server" | null }) {
  const mode = useMode();
  return (
    <p className="flex min-w-0 items-center gap-2 text-sm">
      <span className="min-w-0 rounded border border-ink px-1.5 py-0.5 text-center text-xs font-medium leading-tight">{mode === "demo" ? "Demo · sample data" : mode === "live" ? "Shared workspace" : "Saved in this browser only"}</span>
      {mode === "live" && <button type="button" className="text-xs underline" onClick={() => switchSpace()}>Back to personal</button>}
      {persistence === "memory" ? <span className="hidden text-xs text-muted sm:inline">Changes last until you close this tab</span> : null}
    </p>
  );
}

/** Demo only: act as another sample person to try invitations and teacher confirmation. Clearly labelled. */
function DemoUserSwitch({ ws, inDrawer = false }: { ws: WorkspaceSnapshot | null; inDrawer?: boolean }) {
  const state = useWorkspaceState();
  const mode = useMode();
  if (mode !== "demo" || !ws || state.status !== "ready") return null;
  return (
    <label className={inDrawer ? "mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed border-line px-2 py-2 text-xs text-muted" : "hidden items-center gap-1.5 text-xs text-muted md:flex"}>
      <Icon name="switch" className="size-4" />
      <span>Viewing as</span>
      <select
        className="min-h-8 max-w-36 rounded-xl border border-line bg-surface px-2 text-xs text-ink lg:max-w-52"
        value={ws.currentUserId}
        onChange={(e) => void state.adapter.switchDemoUser(e.target.value)}
        aria-label="Demo: view as another sample person"
      >
        {ws.profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.displayName}
            {ws.classroomMembers.some((c) => c.profileId === p.id && c.role === "teacher") ? " (teacher)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/demo";
  const mode = useMode();
  const state = useWorkspaceState();
  const ws = state.status === "ready" ? state.snapshot : null;
  const persistence = state.status === "ready" ? state.persistence : null;
  const [collapsed, setCollapsed] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const onDesk = pathname === routeFor(mode, "home");

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_KEY) === "collapsed");
    } catch {
      /* storage unavailable: keep the default */
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, c ? "expanded" : "collapsed");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  const closeDrawer = () => drawerRef.current?.close();

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-ink focus:px-3 focus:py-2 focus:text-surface">
        Skip to content
      </a>

      {/* Desktop and tablet sidebar */}
      <aside
        data-bops-avoid="left"
        className={`sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r border-line bg-app px-3 py-4 transition-[width] duration-200 md:flex ${collapsed ? "w-16" : "w-56"}`}
        aria-label="Workspace"
      >
        <div className={`mb-4 flex items-center ${collapsed ? "justify-center" : "justify-between px-1.5"}`}>
          {collapsed ? null : <Wordmark className="text-sm" />}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex size-8 items-center justify-center rounded-xl border border-transparent text-muted hover:border-line hover:text-ink"
          >
            <Icon name={collapsed ? "expand" : "collapse"} className="size-4" />
          </button>
        </div>
        <ProfileButton ws={ws} collapsed={collapsed} />
        <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <nav aria-label="Primary">
            <ul className="relative flex flex-col gap-1">
              <NavIndicator watch={`${pathname}|${collapsed}`} />
              {NAV_ITEMS.map((item) => (
                <li key={item.label}>
                  <NavLink item={item} ws={ws} pathname={pathname} collapsed={collapsed} slider />
                </li>
              ))}
            </ul>
          </nav>
          {onDesk && !collapsed ? <WidgetLibrary /> : null}
        </div>
        <div className="flex flex-col gap-1 pt-2">
          {onDesk && collapsed ? <WidgetLibrary collapsed /> : null}
          <NavLink item={SETTINGS_NAV} ws={ws} pathname={pathname} collapsed={collapsed} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar: demo label and shared notifications (all widths); wordmark and menu on mobile */}
        <div data-bops-avoid="top" className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b border-line bg-app/95 px-3 backdrop-blur-sm md:px-6">
          <div className="flex min-w-0 items-center gap-1.5">
            <Wordmark className="text-sm md:hidden" />
            <DemoLabel persistence={persistence} />
          </div>
          <div className="flex items-center gap-2">
            <QuickJump ws={ws} mode={mode} />
            <DemoUserSwitch ws={ws} />
            <NotificationsLink ws={ws} />
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-surface md:hidden"
              onClick={() => drawerRef.current?.showModal()}
              aria-haspopup="dialog"
            >
              <Icon name="menu" />
              <span className="sr-only">Open menu</span>
            </button>
          </div>
        </div>

        <main id="main" tabIndex={-1} className="tn-canvas min-w-0 flex-1 pb-36 focus:outline-none md:pb-28">
          <div key={pathname + ws?.currentUserId} className="tn-page contents">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile: essential sections in a bottom bar, everything else in the drawer */}
      <nav aria-label="Primary" data-bops-avoid="bottom" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-app pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="relative grid grid-cols-4">
          <NavIndicator watch={pathname} variant="bar" />
          {NAV_ITEMS.filter((i) => i.essential).map((item) => {
            const href = hrefFor(item, ws, mode)!;
            const active = isActive(pathname, href, item);
            return (
              <li key={item.label}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? "font-semibold text-ink" : "text-muted"}`}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {state.status === "ready" ? <Bops key={state.snapshot.currentUserId} ws={state.snapshot} adapter={state.adapter} /> : null}

      <dialog
        ref={drawerRef}
        aria-label="Menu"
        className="ml-auto mr-0 mt-0 h-dvh max-h-dvh w-[min(20rem,88vw)] border-l border-line bg-app p-0 text-ink"
        onClick={(e) => e.target === drawerRef.current && closeDrawer()}
      >
        <div className="flex h-full flex-col px-3 py-4">
          <div className="mb-3 flex items-center justify-between px-1.5">
            <Wordmark className="text-sm" />
            <button type="button" onClick={closeDrawer} className="inline-flex size-10 items-center justify-center rounded-xl border border-line" autoFocus>
              <Icon name="close" />
              <span className="sr-only">Close menu</span>
            </button>
          </div>
          <ProfileButton ws={ws} collapsed={false} onNavigate={closeDrawer} />
          <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <nav aria-label="All sections">
              <ul className="flex flex-col gap-1">
                {NAV_ITEMS.map((item) => (
                  <li key={item.label}>
                    <NavLink item={item} ws={ws} pathname={pathname} collapsed={false} onNavigate={closeDrawer} />
                  </li>
                ))}
              </ul>
            </nav>
            {onDesk ? (
              <details className="group/lib mb-3 mt-3 border-t border-dashed border-line pt-2">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-2.5 text-sm hover:bg-silver-soft">
                  <Icon name="widgets" className="size-4" /> Widget library
                  <Icon name="chevronDown" className="ml-auto size-4 transition-transform group-open/lib:rotate-180" />
                </summary>
                <WidgetLibrary onAdded={closeDrawer} bare />
              </details>
            ) : null}
          </div>
          <DemoUserSwitch ws={ws} inDrawer />
          <NavLink item={SETTINGS_NAV} ws={ws} pathname={pathname} collapsed={false} onNavigate={closeDrawer} />
        </div>
      </dialog>
    </div>
  );
}
