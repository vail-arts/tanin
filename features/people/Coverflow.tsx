"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/features/workspace/Icon";

/**
 * A small, dependency-free coverflow, written for TANIN (the 21st.dev reference component was not reachable without an
 * account, so this is an original implementation of the same idea). Items fan out in 3D around the active one.
 * Arrow keys, Home/End, buttons, swipes and clicks all move it; reduced-motion users get instant moves.
 */
export function Coverflow<T>({
  items,
  keyOf,
  labelOf,
  render,
  index,
  onIndex,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  labelOf: (item: T) => string;
  render: (item: T, active: boolean) => React.ReactNode;
  index: number;
  onIndex: (i: number) => void;
}) {
  const clamp = useCallback((i: number) => Math.max(0, Math.min(items.length - 1, i)), [items.length]);
  const drag = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const [dx, setDx] = useState(0);

  useEffect(() => {
    if (index > items.length - 1) onIndex(Math.max(0, items.length - 1));
  }, [index, items.length, onIndex]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onIndex(clamp(next));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, id: e.pointerId, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const delta = e.clientX - d.x;
    if (Math.abs(delta) > 6) d.moved = true;
    setDx(delta);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const delta = e.clientX - d.x;
    setDx(0);
    if (Math.abs(delta) > 40) onIndex(clamp(index + (delta < 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(delta) / 160))));
  };

  if (items.length === 0) return null;
  const active = items[clamp(index)]!;
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Classmates"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="tn-coverflow relative h-[22rem] w-full touch-pan-y select-none overflow-hidden rounded-lg sm:h-[24rem]"
      >
        <ul className="absolute inset-0" style={{ perspective: "1100px" }}>
          {items.map((item, i) => {
            const offset = i - index + dx / 220;
            const abs = Math.abs(offset);
            if (abs > 3.5) return null; // keep the DOM light for long lists
            const sign = Math.sign(offset);
            const x = sign * (Math.min(abs, 1) * 58 + Math.max(0, abs - 1) * 26); // percent of card width
            const rot = -sign * Math.min(abs, 1) * 48;
            const z = -Math.min(abs, 3) * 110;
            const isActive = i === index;
            return (
              <li
                key={keyOf(item)}
                aria-hidden={!isActive}
                className="tn-coverflow-item absolute left-1/2 top-1/2 w-[min(17rem,72vw)]"
                style={{
                  transform: `translate(-50%, -50%) translateX(${x}%) translateZ(${z}px) rotateY(${rot}deg)`,
                  zIndex: 100 - Math.round(abs * 10),
                  opacity: abs > 2.6 ? 0 : 1 - abs * 0.12,
                  transition: drag.current ? "none" : undefined,
                }}
                onClick={() => {
                  if (!isActive && !drag.current?.moved) onIndex(i);
                }}
              >
                <div className={isActive ? "" : "pointer-events-none"} inert={!isActive}>
                  {render(item, isActive)}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="grid size-10 place-items-center rounded-full border border-ink bg-surface disabled:opacity-30" onClick={() => onIndex(clamp(index - 1))} disabled={index === 0} aria-label="Previous classmate">
          <Icon name="chevronLeft" className="size-4" />
        </button>
        <p className="min-w-24 text-center font-mono text-xs text-muted" aria-live="polite">
          <span className="sr-only">{labelOf(active)}, </span>
          {index + 1} / {items.length}
        </p>
        <button type="button" className="grid size-10 place-items-center rounded-full border border-ink bg-surface disabled:opacity-30" onClick={() => onIndex(clamp(index + 1))} disabled={index === items.length - 1} aria-label="Next classmate">
          <Icon name="chevronRight" className="size-4" />
        </button>
      </div>
    </div>
  );
}
