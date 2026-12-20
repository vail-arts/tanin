"use client";

import { useEffect, useRef } from "react";
import { paintPixelWipe } from "@/features/ui/pixelWipe";

const SPREAD_MS = 480;
const CELL_MS = 135;

export function PixelTransition({ onDone, from = "#000", to = "#fafafa" }: { onDone: () => void; from?: string; to?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = ref.current;
    const stop = !motion.matches && canvas && paintPixelWipe(canvas, to, SPREAD_MS, CELL_MS);
    if (!stop) {
      onDone();
      return;
    }
    // Finish even if rendering is paused while the tab is hidden.
    const timer = window.setTimeout(onDone, SPREAD_MS + CELL_MS + 20);
    motion.addEventListener("change", onDone);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener("change", onDone);
      stop();
    };
  }, [onDone, to]);

  return <canvas ref={ref} className="tn-intro-wipe z-50" style={{ background: from }} aria-hidden="true" />;
}
