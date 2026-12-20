/**
 * Timing for the pixel-grid wipe that plays when the theme switches between light and dark (by hand or at the
 * scheduled time). Same diagonal-with-jitter pattern as the onboarding transition, compressed to stay quick.
 */

/** Spread of cell start times (ms). */
export const THEME_WIPE_SPREAD_MS = 240;
/** Duration of one cell's step-in (ms). Keep in sync with `.tn-wipe-cell` in globals.css. */
export const THEME_WIPE_CELL_MS = 90;
/** When the theme is swapped underneath a fully covered screen, and the overlay starts to clear (ms). */
export const THEME_WIPE_TOTAL_MS = THEME_WIPE_SPREAD_MS + THEME_WIPE_CELL_MS + 20;

/** Cell edge in px: small enough to read as pixels, large enough to stay under ~1,000 cells on ultrawide. */
export function wipeCellSize(viewportWidth: number): number {
  if (viewportWidth < 640) return 40;
  return Math.max(56, Math.ceil(viewportWidth / 40));
}

/** Start delay per cell, row by row: a loose diagonal from the top-left with deterministic jitter. */
export function wipeDelays(cols: number, rows: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const diag = (c / Math.max(1, cols - 1) + r / Math.max(1, rows - 1)) / 2;
      const j = ((Math.sin((r + 1) * 12.9898 + (c + 1) * 78.233) * 43758.5453) % 1 + 1) % 1;
      out.push(Math.round(diag * THEME_WIPE_SPREAD_MS * 0.7 + j * THEME_WIPE_SPREAD_MS * 0.3));
    }
  return out;
}
