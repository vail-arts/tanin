import { wipeCellSize, wipeDelays } from "@/core/themeWipe";

// A single small bitmap keeps the stepped squares crisp at any display density.
// Each tile is drawn at most three times over the whole transition.
const TILE = 16;

export function paintPixelWipe(
  canvas: HTMLCanvasElement,
  color: string,
  spreadMs: number,
  cellMs: number,
) {
  const size = Math.max(wipeCellSize(window.innerWidth), Math.ceil(window.innerHeight / 40));
  const cols = Math.max(1, Math.ceil(window.innerWidth / size));
  const rows = Math.max(1, Math.ceil(window.innerHeight / size));
  canvas.width = cols * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = color;
  const delays = wipeDelays(cols, rows, spreadMs);
  const stages = new Uint8Array(delays.length);
  const start = performance.now();
  let frame = 0;
  let remaining = delays.length;
  let last = -Infinity;

  const render = (now: number) => {
    // Three opacity steps per tile. Avoid redundant work on high-refresh displays.
    if (now - last >= 15) {
      last = now;
      const elapsed = now - start;
      for (let i = 0; i < delays.length; i++) {
        if (stages[i] === 3) continue;
        const step = Math.min(3, Math.floor((elapsed - delays[i]!) * 3 / cellMs));
        if (step <= stages[i]!) continue;
        const x = (i % cols) * TILE;
        const y = Math.floor(i / cols) * TILE;
        const inset = 3 - step;
        if (stages[i] && step < 3) ctx.clearRect(x, y, TILE, TILE);
        ctx.globalAlpha = step / 3;
        ctx.fillRect(x + inset, y + inset, TILE - inset * 2, TILE - inset * 2);
        stages[i] = step;
        if (step === 3) remaining--;
      }
    }
    if (remaining) frame = requestAnimationFrame(render);
  };
  frame = requestAnimationFrame(render);
  return () => cancelAnimationFrame(frame);
}
