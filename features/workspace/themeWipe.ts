import { THEME_WIPE_TOTAL_MS, wipeCellSize, wipeDelays } from "@/core/themeWipe";
import type { ResolvedTheme } from "@/core/theme";

let active: { overlay: HTMLElement; timers: number[]; swap: () => void } | null = null;

function finishActive() {
  if (!active) return;
  active.timers.forEach((t) => window.clearTimeout(t));
  active.swap();
  active.overlay.remove();
  active = null;
}

/**
 * Cover the screen with squares in the next theme's canvas colour, swap the theme underneath once covered, then clear.
 * About 0.35 s to cover and 0.15 s to clear. It never blocks input (pointer-events: none). Under reduced motion the
 * theme swaps at once.
 */
export function pixelThemeSwap(next: ResolvedTheme, swap: () => void): void {
  finishActive();
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    swap();
    return;
  }
  const size = wipeCellSize(window.innerWidth);
  const cols = Math.ceil(window.innerWidth / size);
  const rows = Math.ceil(window.innerHeight / size);
  const overlay = document.createElement("div");
  overlay.className = "tn-wipe";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-theme", next);
  overlay.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  overlay.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  const frag = document.createDocumentFragment();
  for (const d of wipeDelays(cols, rows)) {
    const cell = document.createElement("span");
    cell.className = "tn-wipe-cell";
    cell.style.animationDelay = `${d}ms`;
    frag.appendChild(cell);
  }
  overlay.appendChild(frag);
  document.body.appendChild(overlay);

  let swapped = false;
  const doSwap = () => {
    if (swapped) return;
    swapped = true;
    swap();
  };
  const current = { overlay, timers: [] as number[], swap: doSwap };
  current.timers.push(
    window.setTimeout(() => {
      doSwap();
      overlay.classList.add("tn-wipe-out");
    }, THEME_WIPE_TOTAL_MS),
    window.setTimeout(() => {
      overlay.remove();
      if (active === current) active = null;
    }, THEME_WIPE_TOTAL_MS + 180),
  );
  active = current;
}
