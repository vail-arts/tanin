import { THEME_WIPE_TOTAL_MS, THEME_WIPE_CELL_MS, THEME_WIPE_SPREAD_MS } from "@/core/themeWipe";
import { paintPixelWipe } from "@/features/ui/pixelWipe";
import type { ResolvedTheme } from "@/core/theme";

let active: { overlay: HTMLElement; stop: () => void; timers: number[]; swap: () => void } | null = null;

function finishActive() {
  if (!active) return;
  active.timers.forEach((t) => window.clearTimeout(t));
  active.stop();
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
  const overlay = document.createElement("canvas");
  overlay.className = "tn-wipe";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-theme", next);
  document.body.appendChild(overlay);
  const color = getComputedStyle(overlay).getPropertyValue("--tn-canvas").trim();
  const stop = paintPixelWipe(overlay, color, THEME_WIPE_SPREAD_MS, THEME_WIPE_CELL_MS);
  if (!stop) {
    overlay.remove();
    swap();
    return;
  }

  let swapped = false;
  const doSwap = () => {
    if (swapped) return;
    swapped = true;
    swap();
  };
  const current = { overlay, stop, timers: [] as number[], swap: doSwap };
  current.timers.push(
    window.setTimeout(() => {
      stop();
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
