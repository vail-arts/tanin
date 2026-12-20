"use client";
/**
 * Pointer-based drag and drop for desk widgets (mouse, pen and touch alike). One drag at a time: a library item
 * (add) or a widget (move). The desk registers itself as the drop zone; a floating card follows the pointer.
 */
import { useSyncExternalStore } from "react";
import type { WidgetType } from "@/core/domain/types";

export type DragItem = { readonly kind: "add"; readonly type: WidgetType; readonly label: string } | { readonly kind: "move"; readonly id: string; readonly label: string; readonly width: number; readonly height: number };

export interface DropZone {
  /** Index to insert at, or null when the point is outside the zone. */
  hitTest(x: number, y: number, item: DragItem): number | null;
  drop(item: DragItem, index: number): void;
}

interface State {
  readonly item: DragItem | null;
  readonly index: number | null;
}

let state: State = { item: null, index: null };
const listeners = new Set<() => void>();
let abortDrag: (() => void) | null = null;
let zone: DropZone | null = null;
const set = (next: State) => {
  if (next.item === state.item && next.index === state.index) return;
  state = next;
  listeners.forEach((l) => l());
};

export function registerDropZone(z: DropZone): () => void {
  zone = z;
  return () => {
    if (zone === z) { abortDrag?.(); zone = null; }
  };
}

export function useDragState(): State {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Begin tracking a press. The drag only starts once the pointer has moved a few pixels, so a tap stays a tap.
 * Drag handles set touch-action: none, so touch drags start at once without fighting page scrolling.
 */
export function pressToDrag(e: React.PointerEvent, item: DragItem, opts: { onTap?: () => void } = {}): void {
  if (e.button !== 0 || abortDrag || !e.isPrimary) return;
  abortDrag = cleanup;
  const angle = reduced() ? 0 : -2;
  const startX = e.clientX;
  const startY = e.clientY;
  const pointerId = e.pointerId;
  let dragging = false;
  let ghost: HTMLDivElement | null = null;
  let raf = 0;
  let px = startX;
  let py = startY;

  const place = () => {
    raf = 0;
    if (!ghost) return;
    ghost.style.transform = `translate(${px - 24}px, ${py - 20}px) rotate(${angle}deg)`;
    const index = zone?.hitTest(px, py, item) ?? null;
    set({ item, index });
    const dy = py < 76 ? -12 : py > innerHeight - 76 ? 12 : 0;
    if (dy && index !== null) {
      const before = scrollY;
      window.scrollBy({ top: dy, behavior: "instant" });
      if (scrollY !== before) raf = requestAnimationFrame(place);
    }
  };
  const begin = () => {
    dragging = true;
    ghost = document.createElement("div");
    ghost.className = "tn-drag-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = item.label;
    if (item.kind === "move") ghost.style.width = `${Math.min(item.width, 360)}px`;
    document.body.appendChild(ghost);
    document.documentElement.classList.add("tn-dragging");
    place();
  };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    px = ev.clientX;
    py = ev.clientY;
    if (!dragging) {
      const far = Math.hypot(px - startX, py - startY) > 6;
      if (!far) return;
      begin();
    }
    ev.preventDefault();
    if (!raf) raf = requestAnimationFrame(place);
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const index = dragging ? (zone?.hitTest(ev.clientX, ev.clientY, item) ?? null) : null;
    const wasDragging = dragging;
    cleanup();
    if (wasDragging && index !== null) zone?.drop(item, index);
    if (!wasDragging) opts.onTap?.();
  };
  const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointerId) cleanup(); };
  const key = (ev: KeyboardEvent) => ev.key === "Escape" && cleanup();
  function cleanup() {
    abortDrag = null;
    window.removeEventListener("blur", cleanup);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key);
    if (raf) cancelAnimationFrame(raf);
    ghost?.remove();
    ghost = null;
    document.documentElement.classList.remove("tn-dragging");
    set({ item: null, index: null });
  }
  window.addEventListener("blur", cleanup);
  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key);
}
