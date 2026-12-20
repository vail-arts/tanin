"use client";

import Link from "next/link";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { buttonClass, Notice } from "./ui";
import { useWorkspaceKind, useWorkspaceState } from "./WorkspaceProvider";

/** Renders children once the browser workspace is loaded. Reading local storage is immediate, so there is no splash. */
export function WorkspaceGate({ children }: { children: (ws: WorkspaceSnapshot, adapter: WorkspaceAdapter) => React.ReactNode }) {
  const state = useWorkspaceState();
  const kind = useWorkspaceKind();
  const what = kind === "demo" ? "sample workspace" : "your workspace";
  if (state.status === "loading") return <p className="text-sm text-muted" role="status">Opening the {what}…</p>;
  if (state.status === "missing") {
    return (
      <div className="flex max-w-md flex-col items-start gap-3">
        <p>No workspace is saved in this browser yet. Set one up in a few steps, or look around the demo.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/onboarding" className={buttonClass("primary")}>Get started</Link>
          <Link href="/demo" className={buttonClass()}>Try demo</Link>
        </div>
      </div>
    );
  }
  if (state.status === "error") return <Notice tone="risk">The {what} could not be opened: {state.message}</Notice>;
  return <>{children(state.snapshot, state.adapter)}</>;
}
