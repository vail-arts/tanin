"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * A single marker that slides from the previously active navigation item to the new one, so a route change reads as
 * one object moving rather than two items swapping styles. It follows the item through sidebar collapse and resize.
 */
export function NavIndicator({ watch, variant = "box" }: { watch: string; variant?: "box" | "bar" }) {
  const self = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    // The parent list is the frame of reference (its own ref is not attached yet when this effect first runs).
    const root = self.current?.parentElement;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>('[aria-current="page"]');
      if (!el) return setBox(null);
      const r = el.getBoundingClientRect();
      const c = root.getBoundingClientRect();
      const x = r.left - c.left, y = r.top - c.top;
      setBox(b => b && b.x === x && b.y === y && b.w === r.width && b.h === r.height ? b : { x, y, w: r.width, h: r.height });
    };
    measure();
    const frame = requestAnimationFrame(() => setAnimate(true));
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    // The active item can appear after the first paint (workspace still loading), so watch for it too.
    const mo = new MutationObserver(measure);
    mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
    return () => (cancelAnimationFrame(frame), ro.disconnect(), mo.disconnect());
  }, [watch]);
  if (variant === "bar") {
    return (
      <span
        ref={self}
        aria-hidden="true"
        className="tn-nav-indicator-bar"
        style={{ width: box ? box.w * 0.5 : 0, transform: `translate(${box ? box.x + box.w * 0.25 : 0}px, 0)`, opacity: box ? 1 : 0, transition: animate ? undefined : "none" }}
      />
    );
  }
  return (
    <span
      ref={self}
      aria-hidden="true"
      className="tn-nav-indicator"
      style={{ width: box?.w ?? 0, height: box?.h ?? 0, transform: `translate(${box?.x ?? 0}px, ${box?.y ?? 0}px)`, opacity: box ? 1 : 0, transition: animate ? undefined : "none" }}
    />
  );
}
