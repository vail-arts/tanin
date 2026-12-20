"use client";

import { useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getZonedParts } from "@/core/domain/time";
import type { WidgetLayout, WidgetType, WorkspaceSnapshot } from "@/core/domain/types";
import { WIDGET_TYPES } from "@/core/domain/schemas";
import { addWidget, DEFAULT_WIDGETS, moveWidget, orderedWidgets, removeWidget, resizeWidget, setWidgetHeight, toggleWidget, updateWidgetSettings, WIDGET_ROW_PX } from "@/core/layout";
import type { WorkspaceAdapter } from "@/data/adapter";
import { useNow } from "@/features/workspace/hooks";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Notice } from "@/features/workspace/ui";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { SketchTitle } from "@/features/ui/sketch";
import { pressToDrag, registerDropZone, useDragState } from "./dnd";
import { WIDGET_BLURBS } from "./widgetMeta";
import { WIDGET_BODY, WIDGET_TITLES, type WidgetProps } from "./widgets";

const SPAN_CLASS = { 1: "", 2: "md:col-span-2", 3: "md:col-span-2 xl:col-span-3" } as const;
const DESK_ROW = 8;
const DESK_GAP = 16;
/** Grid rows a block of this height needs, including the gap below it. */
const rowsFor = (px: number) => Math.max(1, Math.ceil((px + DESK_GAP) / DESK_ROW));

function greeting(hour: number): string {
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function HomeView() {
  return (
    <div className="tn-canvas min-h-full px-4 py-6 md:px-8 md:py-8">
      <WorkspaceGate>{(ws, adapter) => <Desk ws={ws} adapter={adapter} />}</WorkspaceGate>
    </div>
  );
}

function Desk({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const now = useNow(30_000);
  const [error, setError] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const drag = useDragState();
  const widgets = useMemo(() => orderedWidgets(ws.widgets), [ws.widgets]);
  const saveRef = useRef<(next: WidgetLayout[]) => Promise<void>>(async () => {});
  const listRef = useRef(ws.widgets);
  listRef.current = ws.widgets;

  const save = async (next: WidgetLayout[]) => {
    setError(null);
    const res = await adapter.updateSettings({ widgets: next });
    if (!res.ok) setError(res.error.message);
  };
  saveRef.current = save;

  // Measure real masonry rectangles. The insertion marker never occupies grid space.
  useEffect(() => {
    return registerDropZone({
      hitTest(x, y, item) {
        const grid = gridRef.current;
        if (!grid) return null;
        const r = grid.getBoundingClientRect();
        if (x < r.left - 24 || x > r.right + 24 || y < r.top - 48 || y > r.bottom + 120) return null;
        const items = [...grid.querySelectorAll<HTMLElement>("[data-widget-id]")];
        let distance = Infinity;
        let index = items.length;
        const single = window.innerWidth < 768;
        const source = item.kind === "move" ? items.findIndex(el => el.dataset.widgetId === item.id) : -1;
        items.forEach((el, i) => {
          const b = el.getBoundingClientRect();
          const dx = Math.max(0, b.left - x, x - b.right);
          const dy = Math.max(0, b.top - y, y - b.bottom);
          const d = dx * dx + dy * dy;
          if (d >= distance) return;
          distance = d;
          // On a card, move to its index in either direction (including an adjacent
          // card). In the gaps or when adding a new widget use the nearest edge.
          const after = source >= 0 && d === 0 ? i > source
            : single || dy > 0 ? y > b.top + b.height / 2 : x > b.left + b.width / 2;
          index = i + Number(after);
        });
        return y > r.bottom ? items.length : index;
      },
      drop(item, index) {
        const current = orderedWidgets(listRef.current);
        const ids = current.map((w) => w.widgetId);
        const target = ids[index];
        const before = target && !(item.kind === "move" && target === item.id) ? { before: target } : undefined;
        if (item.kind === "add") void saveRef.current(addWidget(listRef.current, item.type, before));
        else {
          const fromIdx = ids.indexOf(item.id);
          if (index === fromIdx || index === fromIdx + 1) return;
          void saveRef.current(moveWidget(listRef.current, item.id, before ?? "end"));
        }
      },
    });
  }, []);

  // Pointer motion changes only the frame and drop marker. Keep editors, timers and
  // workload calculations mounted with the same React elements throughout a drag.
  const bodies = useMemo(() => now === null ? [] : widgets.map(w => (
    <WidgetBody key={w.widgetId} type={w.type} ws={ws} adapter={adapter} now={now} widget={w}
      onSettings={(st) => void saveRef.current(updateWidgetSettings(listRef.current, w.widgetId, st))} />
  )), [widgets, ws, adapter, now]);

  useFlip(gridRef, (now === null ? "loading" : "") + widgets.map((w) => `${w.widgetId}:${w.gridSpan}:${w.collapsed}:${w.settings.h ?? ""}`).join("|"));

  if (now === null) return null;
  const tz = ws.timeZone;
  const me = ws.profiles.find((p) => p.id === ws.currentUserId);
  const parts = getZonedParts(now, tz);
  const moving = drag.item?.kind === "move" ? drag.item : null;
  const pins = widgets.filter(w => w.pinned).length;
  const pinned = moving && widgets.find(w => w.widgetId === moving.id)?.pinned;
  const dropAt = drag.index === null ? null : pinned ? Math.min(pins, drag.index) : Math.max(pins, drag.index);

  const source = moving ? widgets.findIndex(w => w.widgetId === moving.id) : -1;
  const markAfter = dropAt !== null && (dropAt === widgets.length || (source >= 0 && dropAt > source));
  const columns = () => {
    const el = gridRef.current;
    if (!el) return 1;
    return getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length;
  };

  const cells: React.ReactNode[] = widgets.map((w, i) => (
    <WidgetFrame
      key={w.widgetId}
      widget={w}
      first={i === 0 || i === pins}
      last={i === widgets.length - 1 || i === pins - 1}
      marker={markAfter ? dropAt === i + 1 ? "after" : null : dropAt === i ? "before" : null}
      dragging={drag.item?.kind === "move" && drag.item.id === w.widgetId}
      onMove={(d) => save(moveWidget(ws.widgets, w.widgetId, d))}
      onResize={(box) => {
        // One save for both axes: two saves built from the same list would let the second undo the first.
        let next = ws.widgets;
        if (box.span !== undefined) next = resizeWidget(next, w.widgetId, box.span);
        if (box.h !== undefined) next = setWidgetHeight(next, w.widgetId, box.h);
        void save(next);
      }}
      onToggle={(k) => save(toggleWidget(ws.widgets, w.widgetId, k))}
      onRemove={() => save(removeWidget(ws.widgets, w.widgetId))}
      columns={columns}
    >
      {bodies[i]}
    </WidgetFrame>
  ));

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-muted">{new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(now)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-[28px]">
            <SketchTitle>{greeting(parts.hour)}{me ? `, ${me.displayName.split(" ")[0]}` : ""}</SketchTitle>
          </h1>
        </div>
        <AddWidgetMenu ws={ws} onAdd={(t) => void save(addWidget(ws.widgets, t))} />
      </header>
      {error ? <div className="mb-4"><Notice tone="risk">{error}</Notice></div> : null}

      {widgets.length === 0 ? (
        <div ref={gridRef} className={`flex flex-col items-start gap-3 rounded-2xl border border-dashed p-6 transition-colors ${drag.item ? "border-ink bg-surface" : "border-silver bg-surface"}`}>
          <p>{drag.item ? "Drop it here." : "Your desk is empty. Drag widgets in from the library, or bring back the default four."}</p>
          <button type="button" className={buttonClass("primary")} onClick={() => save([...DEFAULT_WIDGETS])}>Restore default widgets</button>
        </div>
      ) : (
        <div ref={gridRef} className="tn-desk grid [overflow-anchor:none] grid-flow-row-dense grid-cols-1 items-start gap-x-4 md:grid-cols-2 xl:grid-cols-3">
          {cells}
        </div>
      )}
      <p className="mt-6 text-xs text-muted">
        Drag a widget by its handle to move it, drag its corner to resize, or use its menu. Removing a widget never deletes your tasks or notes.{" "}
        <button type="button" className="underline underline-offset-4" onClick={() => save([...DEFAULT_WIDGETS])}>Reset layout</button>
      </p>
    </>
  );
}

/** Narrow screens have no sidebar library, so the desk keeps its own add menu. */
function useDismissMenu(open: boolean, close: (value: boolean) => void) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!root.current?.contains(e.target as Node)) close(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close(false); root.current?.querySelector("button")?.focus(); }
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("focusin", outside);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", key);
    };
  }, [open, close]);
  return root;
}

function AddWidgetMenu({ ws, onAdd }: { ws: WorkspaceSnapshot; onAdd: (t: WidgetType) => void }) {
  const [open, setOpen] = useState(false);
  const menuRef = useDismissMenu(open, setOpen);
  const missing = WIDGET_TYPES.filter((t) => !ws.widgets.some((w) => w.type === t));
  return (
    <div ref={menuRef} className="relative flex gap-2">
      <button type="button" className={buttonClass()} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="add-widget" disabled={missing.length === 0}>
        <Icon name="plus" className="size-4" /> Add widget
      </button>
      {open ? (
        <div id="add-widget" role="menu" className="tn-pop absolute left-0 top-12 z-30 max-h-[55dvh] w-64 overflow-y-auto min-[440px]:left-auto min-[440px]:right-0 rounded-2xl border border-ink bg-surface p-1.5 shadow-hard-lg" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          {missing.map((t) => (
            <button key={t} role="menuitem" type="button" className="flex min-h-10 w-full flex-col items-start justify-center rounded-xl px-3 py-1.5 text-left text-sm hover:bg-silver-soft" onClick={() => (onAdd(t), setOpen(false))}>
              <span className="font-medium">{WIDGET_TITLES[t]}</span>
              <span className="text-xs text-muted">{WIDGET_BLURBS[t]}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** FLIP: when the layout key changes, every widget glides from where it was to where it is now. */
function useFlip(gridRef: React.RefObject<HTMLDivElement | null>, key: string) {
  const rects = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animations: Animation[] = [];
    const next = new Map<string, DOMRect>();
    grid.querySelectorAll<HTMLElement>("[data-widget-id]").forEach((el) => {
      const id = el.dataset.widgetId!;
      const r = el.getBoundingClientRect();
      next.set(id, r);
      const prev = rects.current.get(id);
      if (reduce) return;
      if (!prev) {
        // A widget that just arrived settles into its slot (not on first paint).
        if (rects.current.size) animations.push(el.animate([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.3,1.3,.5,1)" }));
        return;
      }
      const dx = prev.left - r.left;
      const dy = prev.top - r.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(prev.width - r.width) < 1) return;
      animations.push(el.animate(
        [{ transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scaleX(${prev.width / (r.width || 1)})` }, { transformOrigin: "top left", transform: "none" }],
        { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" },
      ));
    });
    rects.current = next;
    return () => animations.forEach(animation => animation.cancel());
  }, [key, gridRef]);
}

function WidgetBody({ type, ...props }: { type: WidgetType } & WidgetProps) {
  const Body = WIDGET_BODY[type];
  return <Body {...props} />;
}

function WidgetFrame({
  widget,
  children,
  first,
  last,
  marker,
  dragging,
  onMove,
  onResize,
  onToggle,
  onRemove,
  columns,
}: {
  widget: WidgetLayout;
  children: React.ReactNode;
  first: boolean;
  last: boolean;
  marker: "before" | "after" | null;
  dragging: boolean;
  onMove: (d: -1 | 1) => void;
  onResize: (box: { span?: number; h?: number | null }) => void;
  onToggle: (k: "collapsed" | "pinned") => void;
  onRemove: () => void;
  columns: () => number;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useDismissMenu(menu, setMenu);
  const [resizing, setResizing] = useState<{ span: number; h: number | null } | null>(null);
  const ref = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const title = WIDGET_TITLES[widget.type as WidgetType];
  const headingId = `${widget.widgetId}-title`;
  const height = typeof widget.settings.h === "number" ? widget.settings.h : null;

  const stopResize = useRef<(() => void) | null>(null);
  useEffect(() => () => stopResize.current?.(), []);

  // Corner resize: sideways snaps to whole grid columns, downwards to 40 px rows. A live outline shows the result.
  const startResize = (e: React.PointerEvent) => {
    const el = ref.current;
    const body = bodyRef.current;
    if (!el || !body || e.button !== 0 || !e.isPrimary || stopResize.current) return;
    e.preventDefault();
    const cols = columns();
    const startX = e.clientX;
    const startY = e.clientY;
    const startSpan = Math.min(widget.gridSpan, cols);
    const colWidth = (el.offsetWidth + DESK_GAP) / startSpan;
    const startH = body.getBoundingClientRect().height;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    let span = startSpan;
    let h: number | null = height;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const oldSpan = span;
      const oldHeight = h;
      span = cols < 2 ? startSpan : Math.min(cols, Math.max(1, Math.round(startSpan + (ev.clientX - startX) / colWidth)));
      const dy = ev.clientY - startY;
      h = Math.abs(dy) < 8 ? height : Math.min(1200, Math.max(160, Math.round((startH + dy) / WIDGET_ROW_PX) * WIDGET_ROW_PX));
      if (span !== oldSpan || h !== oldHeight) setResizing({ span, h });
    };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") cancel(); };
    const cancel = () => {
      stopResize.current = null;
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancel);
      target.removeEventListener("pointercancel", cancel);
      target.removeEventListener("lostpointercapture", cancel);
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
      setResizing(null);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      move(ev);
      cancel();
      const box: { span?: number; h?: number | null } = {};
      if (span !== startSpan) box.span = span;
      if (h !== height) box.h = h;
      if (box.span !== undefined || box.h !== undefined) onResize(box);
    };
    stopResize.current = cancel;
    window.addEventListener("keydown", key);
    window.addEventListener("blur", cancel);
    target.addEventListener("pointercancel", cancel);
    target.addEventListener("lostpointercapture", cancel);
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  // Masonry packing: the desk grid has 8 px rows, so each frame spans exactly as many rows as it is tall.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const rows = `span ${rowsFor(el.offsetHeight)}`;
      if (el.style.gridRowEnd !== rows) el.style.gridRowEnd = rows;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shownSpan = (resizing?.span ?? widget.gridSpan) as 1 | 2 | 3;
  const shownH = resizing ? resizing.h : height;
  const item = "flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-silver-soft disabled:opacity-40";
  return (
    <section
      ref={ref}
      data-widget-id={widget.widgetId}
      aria-labelledby={headingId}
      className={`tn-widget group relative mb-4 flex min-w-0 flex-col self-start rounded-2xl border bg-surface ${SPAN_CLASS[shownSpan]} ${resizing ? "border-ink shadow-hard" : "border-line"} ${dragging ? "tn-widget-lifted" : ""}`}
    >
      {marker ? <div aria-hidden="true" className={`tn-drop-slot pointer-events-none absolute inset-x-0 z-10 h-2 rounded-full ${marker === "before" ? "-top-3" : "-bottom-3"}`} /> : null}
      <header className="flex items-center gap-1 border-b border-dashed border-line py-1.5 pl-1.5 pr-1.5">
        <button
          type="button"
          onPointerDown={(e) => pressToDrag(e, { kind: "move", id: widget.widgetId, label: title, width: ref.current?.getBoundingClientRect().width ?? 280, height: 80 })}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), !first && onMove(-1));
            if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), !last && onMove(1));
          }}
          className="inline-flex size-8 cursor-grab touch-none items-center justify-center rounded-lg text-muted hover:bg-silver-soft hover:text-ink active:cursor-grabbing"
          aria-label={`Move ${title}. Drag, or use arrow keys.`}
          title="Drag to move"
        >
          <Icon name="grip" className="size-4" />
        </button>
        <h2 id={headingId} className="min-w-0 flex-1 truncate pl-1 text-[15px] font-semibold">
          {title}
          {widget.pinned ? <span className="sr-only"> (pinned)</span> : null}
        </h2>
        {widget.pinned ? <Icon name="pin" className="size-3.5 text-muted" /> : null}
        <button type="button" className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-silver-soft hover:text-ink" onClick={() => onToggle("collapsed")} aria-expanded={!widget.collapsed} aria-label={widget.collapsed ? `Expand ${title}` : `Collapse ${title}`}>
          <Icon name={widget.collapsed ? "chevronDown" : "chevronUp"} className="size-4" />
        </button>
        <div ref={menuRef} className="relative">
          <button type="button" className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-silver-soft hover:text-ink" aria-haspopup="menu" aria-expanded={menu} aria-label={`${title} options`} onClick={() => setMenu((m) => !m)}>
            <Icon name="dots" className="size-4" />
          </button>
          {menu ? (
            <div role="menu" className="tn-pop absolute right-0 top-9 z-30 w-52 rounded-2xl border border-ink bg-surface p-1.5 shadow-hard-lg" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
              <button role="menuitem" type="button" className={item} disabled={first} onClick={() => { onMove(-1); setMenu(false); }}><Icon name="chevronLeft" className="size-4" /> Move earlier</button>
              <button role="menuitem" type="button" className={item} disabled={last} onClick={() => { onMove(1); setMenu(false); }}><Icon name="chevronRight" className="size-4" /> Move later</button>
              <div className="my-1 border-t border-line" />
              {([1, 2, 3] as const).map((sp) => (
                <button key={sp} role="menuitemradio" aria-checked={widget.gridSpan === sp} type="button" className={item} onClick={() => { onResize({ span: sp }); setMenu(false); }}>
                  <span className="inline-flex w-4 justify-center">{widget.gridSpan === sp ? <Icon name="check" className="size-4" /> : null}</span>
                  {sp === 1 ? "Narrow" : sp === 2 ? "Wide" : "Full width"}
                </button>
              ))}
              {height !== null ? <button role="menuitem" type="button" className={item} onClick={() => { onResize({ h: null }); setMenu(false); }}><Icon name="resize" className="size-4" /> Fit height to content</button> : null}
              <div className="my-1 border-t border-line" />
              <button role="menuitem" type="button" className={item} onClick={() => { onToggle("pinned"); setMenu(false); }}><Icon name="pin" className="size-4" /> {widget.pinned ? "Unpin" : "Pin to top"}</button>
              <button role="menuitem" type="button" className={`${item} text-risk`} onClick={() => { onRemove(); setMenu(false); }}><Icon name="trash" className="size-4" /> Remove widget</button>
            </div>
          ) : null}
        </div>
      </header>
      {widget.collapsed ? null : (
        <div ref={bodyRef} className="min-w-0 overflow-y-auto p-4" style={shownH !== null ? { height: shownH } : undefined}>
          {children}
        </div>
      )}
      {widget.collapsed ? null : (
        <span
          onPointerDown={startResize}
          className="absolute bottom-1 right-1 grid size-6 cursor-nwse-resize touch-none place-items-center rounded-xl text-silver opacity-60 transition-opacity hover:text-ink group-hover:opacity-100"
          title="Drag to resize"
          aria-hidden="true"
        >
          <svg viewBox="0 0 16 16" className="size-4"><path d="M14 6v8H6M14 10v4h-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
        </span>
      )}
      {resizing ? <span className="pointer-events-none absolute -top-7 right-0 rounded-full bg-ink px-2 py-0.5 font-mono text-[11px] text-surface">{shownSpan} col{shownSpan > 1 ? "s" : ""}{shownH ? ` · ${shownH}px` : ""}</span> : null}
    </section>
  );
}
