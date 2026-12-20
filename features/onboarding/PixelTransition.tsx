"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * Black-to-white pixel-grid wipe. Squares light up in a loose diagonal with jitter, then the overlay hands over.
 * The cell count follows the viewport, so it works from phones to ultrawide. Reduced motion: no squares, instant.
 */
export function PixelTransition({ onDone, from = "#000", to = "#fafafa" }: { onDone: () => void; from?: string; to?: string }) {
  const [grid, setGrid] = useState<{ cols: number; rows: number } | null>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDone();
      return;
    }
    const cell = window.innerWidth < 640 ? 40 : 56;
    setGrid({ cols: Math.ceil(window.innerWidth / cell), rows: Math.ceil(window.innerHeight / cell) });
    const t = window.setTimeout(onDone, 950);
    return () => window.clearTimeout(t);
  }, [onDone]);

  const delays = useMemo(() => {
    if (!grid) return [];
    const out: number[] = [];
    for (let r = 0; r < grid.rows; r++)
      for (let c = 0; c < grid.cols; c++) {
        const diag = (c / grid.cols + r / grid.rows) / 2;
        // Deterministic jitter so renders are stable.
        const j = ((Math.sin((r + 1) * 12.9898 + (c + 1) * 78.233) * 43758.5453) % 1 + 1) % 1;
        out.push(Math.round(diag * 520 + j * 260));
      }
    return out;
  }, [grid]);

  if (!grid) return <div className="fixed inset-0 z-50" style={{ background: from }} aria-hidden="true" />;
  return (
    <div
      className="fixed inset-0 z-50 grid"
      style={{ background: from, gridTemplateColumns: `repeat(${grid.cols}, 1fr)`, gridTemplateRows: `repeat(${grid.rows}, 1fr)` }}
      aria-hidden="true"
    >
      {delays.map((d, i) => (
        <span key={i} className="tn-pixel-cell" style={{ background: to, animationDelay: `${d}ms` }} />
      ))}
    </div>
  );
}
