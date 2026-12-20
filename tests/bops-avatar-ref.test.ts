// @vitest-environment jsdom
import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// jsdom has no canvas or matchMedia: give the sprite a do-nothing 2D context so the component can mount.
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const ctx = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined };
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as HTMLCanvasElement["getContext"];
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

let cleanup: (() => void) | null = null;
afterEach(() => cleanup?.());

describe("BopsAvatar ref", () => {
  it("hands the live sprite to its parent after mount (regression: the ref was null, so intro beats and the flight never ran)", async () => {
    const { BopsAvatar } = await import("@/features/bops/Avatar");
    const { BopsSprite } = await import("@/features/bops/sprite");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const ref = createRef<InstanceType<typeof BopsSprite> | null>();
    await act(async () => {
      root.render(createElement(BopsAvatar, { ref, size: 88, settings: { color: "ink", accessory: "none", motion: "full" } }));
    });
    cleanup = () => { act(() => root.unmount()); host.remove(); };
    expect(ref.current).toBeInstanceOf(BopsSprite);
  });
});

it("keeps timed reactions on one animation frame and stops for portraits and unmount", async () => {
  const { BopsSprite } = await import("@/features/bops/sprite");
  const pending = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    pending.set(++id, fn);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (n: number) => pending.delete(n));
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const sprite = new BopsSprite(canvas);
  try {
    sprite.react("hop");
    sprite.react("nod");
    const start = performance.now();
    for (let i = 1; i <= 80; i++) {
      expect(pending.size).toBe(1);
      const [frame, draw] = [...pending][0]!;
      pending.delete(frame);
      draw(start + i * 20);
    }
    sprite.setPortrait(true);
    sprite.react("hop");
    expect(pending.size).toBe(0);
    sprite.setPortrait(false);
    expect(pending.size).toBe(1);
  } finally {
    sprite.destroy();
    canvas.remove();
    vi.unstubAllGlobals();
  }
  expect(pending.size).toBe(0);
});
