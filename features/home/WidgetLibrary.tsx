"use client";

import { useEffect, useRef, useState } from "react";
import { WIDGET_TYPES } from "@/core/domain/schemas";
import type { WidgetType } from "@/core/domain/types";
import { addWidget, removeWidget } from "@/core/layout";
import { Icon } from "@/features/workspace/Icon";
import { useWorkspaceState } from "@/features/workspace/WorkspaceProvider";
import { pressToDrag } from "./dnd";
import { WIDGET_BLURBS, WIDGET_TITLES } from "./widgetMeta";

/**
 * The widget library in the sidebar (desk page only). Drag a widget onto the desk to place it exactly, or tap to
 * add it at the end. Widgets already on the desk can be taken off from here; nothing they show is deleted.
 */
export function WidgetLibrary({ collapsed = false, bare = false, onAdded }: { collapsed?: boolean; bare?: boolean; onAdded?: () => void }) {
  const state = useWorkspaceState();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => (window.removeEventListener("pointerdown", close), window.removeEventListener("keydown", esc));
  }, [open]);
  if (state.status !== "ready") return null;
  const { snapshot: ws, adapter } = state;
  const onDesk = new Set(ws.widgets.map((w) => w.type));
  const add = (t: WidgetType) => (void adapter.updateSettings({ widgets: addWidget(ws.widgets, t) }), onAdded?.());
  const remove = (t: WidgetType) => {
    const w = ws.widgets.find((x) => x.type === t);
    if (w) void adapter.updateSettings({ widgets: removeWidget(ws.widgets, w.widgetId) });
  };

  const available = WIDGET_TYPES.filter((t) => !onDesk.has(t));
  const placed = WIDGET_TYPES.filter((t) => onDesk.has(t));
  const list = (
    <div className="flex flex-col gap-3">
      {available.length ? (
        <ul className="flex flex-col gap-1.5">
          {available.map((t) => (
            <li key={t}>
              <button
                type="button"
                className="tn-lib-item flex w-full cursor-grab touch-none items-start gap-2 rounded-xl border border-dashed border-line bg-surface px-2.5 py-2 text-left text-sm hover:border-ink active:cursor-grabbing"
                aria-label={`Add ${WIDGET_TITLES[t]} to your desk`}
                onPointerDown={(e) => pressToDrag(e, { kind: "add", type: t, label: WIDGET_TITLES[t] }, { onTap: () => add(t) })}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), add(t))}
              >
                <Icon name="plus" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block font-medium">{WIDGET_TITLES[t]}</span>
                  <span className="block text-xs leading-snug text-muted">{WIDGET_BLURBS[t]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1.5 text-xs text-muted">Every widget is on your desk.</p>
      )}
      {placed.length ? (
        <div>
          <h3 className="px-1.5 pb-1 text-xs text-muted">On your desk</h3>
          <ul className="flex flex-col">
            {placed.map((t) => (
              <li key={t} className="flex min-h-8 items-center gap-2 rounded-lg pl-1.5 text-sm hover:bg-silver-soft">
                <Icon name="check" className="size-3.5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate">{WIDGET_TITLES[t]}</span>
                <button type="button" className="grid size-8 place-items-center rounded-lg text-muted hover:text-ink" aria-label={`Take ${WIDGET_TITLES[t]} off your desk`} title="Take off desk" onClick={() => remove(t)}>
                  <Icon name="close" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );

  if (collapsed) {
    return (
      <div className="relative" ref={panel}>
        <button type="button" className="flex min-h-10 w-full items-center justify-center rounded-xl border border-transparent hover:border-line" aria-expanded={open} aria-controls="widget-library" title="Widgets" onClick={() => setOpen((o) => !o)}>
          <Icon name="widgets" />
          <span className="sr-only">Widgets</span>
        </button>
        {open ? (
          <div id="widget-library" className="tn-pop absolute bottom-0 left-full z-40 ml-3 max-h-[70dvh] w-64 overflow-y-auto rounded-2xl border border-ink bg-app p-2 shadow-hard-lg">
            <p className="px-1.5 pb-2 text-xs text-muted">Drag onto your desk or tap to add.</p>
            {list}
          </div>
        ) : null}
      </div>
    );
  }
  if (bare) return <div className="pt-1">{list}</div>;
  return (
    <section aria-labelledby="widget-library-h" className="mt-4 min-h-0 border-t border-dashed border-line pt-3">
      <h2 id="widget-library-h" className="mb-1 flex items-center gap-1.5 px-1.5 text-xs font-semibold"><Icon name="widgets" className="size-4" /> Widgets</h2>
      <p className="mb-2 px-1.5 text-xs text-muted">Drag onto your desk or tap to add.</p>
      {list}
    </section>
  );
}
