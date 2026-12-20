"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { AppMode, WorkspaceSnapshot } from "@/core/domain/types";
import { routeFor, type SectionKey } from "@/core/routes";
import type { LoadNotice, LoadedWorkspace, WorkspaceAdapter } from "@/data/adapter";
import { createDemoAdapter, DEMO_STORAGE_KEY } from "@/data/demo/adapter";
import { getBrowserStorage } from "@/data/demo/storage";
import { LOCAL_STORAGE_KEY } from "@/data/local/seed";

import { AccountGate } from "./AccountGate";
import { createLiveAdapter } from "@/data/live/adapter";
export type WorkspaceKind = AppMode;

export type WorkspaceState =
  | { readonly status: "loading" }
  | { readonly status: "missing" }
  | { readonly status: "error"; readonly message: string }
  | {
      readonly status: "ready";
      readonly snapshot: WorkspaceSnapshot;
      readonly notice: LoadNotice;
      readonly persistence: LoadedWorkspace["persistence"];
      readonly adapter: WorkspaceAdapter;
    };

interface WorkspaceContextValue {
  readonly state: WorkspaceState;
  readonly kind: WorkspaceKind;
  readonly mode: AppMode;
}

const WorkspaceContext = createContext<WorkspaceContextValue>({ state: { status: "loading" }, kind: "demo", mode: "demo" });

const DUE_CHECK_MS = 30_000;

export function WorkspaceProvider({ kind, children }: { kind: "demo" | "local"; children: React.ReactNode }) {
  if (kind === "demo") return <Connected kind={kind}>{children}</Connected>;
  return <AccountGate>{actor => <Connected kind="local" actor={actor}>{children}</Connected>}</AccountGate>;
}

function Connected({kind: source, actor, children}: {kind:"demo"|"local";actor?:string;children:React.ReactNode}) {
  const kind = actor ? "live" : source;
  const [state, setState] = useState<WorkspaceState>({ status: "loading" });

  useEffect(() => {
    const key = kind === "demo" ? DEMO_STORAGE_KEY : LOCAL_STORAGE_KEY;
    const adapter = actor ? createLiveAdapter(actor) : createDemoAdapter({ storage: getBrowserStorage(), storageKey: key, mode: source, ...(source === "local" ? { seed: null } : {}) });
    let alive = true;
    let firstNotice: LoadNotice | null = null;

    let version = 0;
    const refresh = async () => {
      const current = ++version;
      const res = await adapter.load();
      if (!alive || current !== version) return;
      if (!res.ok) {
        setState(res.error.code === "NOT_FOUND" ? { status: "missing" } : { status: "error", message: res.error.message });
        return;
      }
      firstNotice ??= res.value.notice;
      setState({ status: "ready", snapshot: res.value.snapshot, notice: firstNotice, persistence: res.value.persistence, adapter });
    };

    const checkDue = () => void adapter.processDue();
    void refresh().then(checkDue);
    const unsubscribe = adapter.subscribe(() => void refresh());
    const onStorage = (e: StorageEvent) => e.key === key && void refresh();
    const onVisible = () => document.visibilityState === "visible" && checkDue();
    const timer = window.setInterval(checkDue, DUE_CHECK_MS);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [kind, source, actor]);

  const value = useMemo<WorkspaceContextValue>(() => ({ state, kind, mode: kind }), [state, kind]);
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

/** Kept for existing imports: the demo workspace. */
export function DemoWorkspaceProvider({ children }: { children: React.ReactNode }) {
  return <WorkspaceProvider kind="demo">{children}</WorkspaceProvider>;
}

export function useWorkspaceState(): WorkspaceState {
  return useContext(WorkspaceContext).state;
}

export function useWorkspaceKind(): WorkspaceKind {
  return useContext(WorkspaceContext).kind;
}

/** Route builder bound to the current workspace (/demo/... or /app/...). */
export function useRoute(): (section: SectionKey, id?: string) => string {
  const { mode } = useContext(WorkspaceContext);
  return useCallback((section: SectionKey, id?: string) => routeFor(mode, section, id), [mode]);
}

export function useMode(): AppMode {
  return useContext(WorkspaceContext).mode;
}
