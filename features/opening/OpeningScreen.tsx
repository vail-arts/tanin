"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LOCAL_STORAGE_KEY } from "@/data/local/seed";
import { SketchArrow } from "@/features/ui/sketch";
import { TanentSpark } from "@/features/brand/marks";
import { Wordmark } from "@/features/workspace/ui";

// The shader is decorative: it loads after the page is interactive and never blocks the first paint.
const MeshShader = dynamic(() => import("./MeshShader"), { ssr: false, loading: () => null });

export function OpeningScreen() {
  const [returning, setReturning] = useState(false);
  useEffect(() => {
    try {
      setReturning(window.localStorage.getItem(LOCAL_STORAGE_KEY) !== null);
    } catch {
      // Storage blocked: treat as a first visit.
    }
  }, []);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-black text-[#f2f2f2]" style={{ colorScheme: "dark" }}>
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        <MeshShader />
      </div>
      {/* Faint dot grid with a few broken guide lines, the same paper language as the workspace. */}
      <div className="tn-opening-grid pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />

      <header className="flex items-center gap-3 px-6 py-5 sm:px-10">
        <Wordmark className="text-base text-[#f2f2f2]" />
        <span className="inline-flex items-center gap-1 text-xs text-[#a7adb8]"><TanentSpark className="size-3" />by TANENT</span>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 pb-20 text-center">
        <h1 className="max-w-[13ch] text-[clamp(2.6rem,7.5vw,5.5rem)] font-semibold leading-[0.98] tracking-[-0.035em]">Make room for what matters.</h1>
        <p className="mt-6 max-w-[40ch] text-base text-[#b9bec7] sm:text-lg">Studies, projects, teams and time, planned fairly and kept in one place.</p>
        <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row">
          {returning ? (
            <Link href="/app" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#f2f2f2] px-7 text-sm font-medium text-black transition-transform duration-150 hover:bg-white focus-visible:outline-[#f2f2f2] active:translate-y-px">
              Open your workspace
            </Link>
          ) : (
            <Link href="/onboarding" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#f2f2f2] px-7 text-sm font-medium text-black transition-transform duration-150 hover:bg-white focus-visible:outline-[#f2f2f2] active:translate-y-px">
              Get started
            </Link>
          )}
          <span className="relative">
            <Link href="/demo" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#6b6f76] px-7 text-sm font-medium text-[#f2f2f2] transition-colors duration-150 hover:border-[#f2f2f2] focus-visible:outline-[#f2f2f2] active:translate-y-px">
              Try demo
            </Link>
            <span className="pointer-events-none absolute left-full top-1/2 hidden w-40 -translate-y-1/2 items-center gap-1 pl-2 text-left text-xs text-[#a7adb8] md:flex" aria-hidden="true">
              <SketchArrow className="h-6 w-10 shrink-0 -scale-x-100 text-[#a7adb8]" />
              no account needed
            </span>
          </span>
        </div>
        <p className="mt-5 text-xs text-[#8e949e] md:hidden">The demo uses sample data in this browser. No account needed.</p>
      </main>
    </div>
  );
}
