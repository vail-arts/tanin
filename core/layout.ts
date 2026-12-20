/** Pure operations on the Home widget layout. The UI persists the result with adapter.updateSettings. */
import type { WidgetLayout, WidgetType } from "@/core/domain/types";

export const DEFAULT_WIDGETS: readonly WidgetLayout[] = [
  { widgetId: "w-today", type: "today_plan", order: 0, gridSpan: 1, collapsed: false, settings: {} },
  { widgetId: "w-deadline", type: "nearest_deadline", order: 1, gridSpan: 1, collapsed: false, settings: {} },
  { widgetId: "w-team", type: "team_workload", order: 2, gridSpan: 2, collapsed: false, settings: {} },
  { widgetId: "w-notes", type: "notes", order: 3, gridSpan: 1, collapsed: false, settings: {} },
];

export function orderedWidgets(list: readonly WidgetLayout[]): WidgetLayout[] {
  return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || a.order - b.order || a.widgetId.localeCompare(b.widgetId));
}

const renumber = (list: readonly WidgetLayout[]) => list.map((w, i) => (w.order === i ? w : { ...w, order: i }));

export function moveWidget(list: readonly WidgetLayout[], id: string, to: -1 | 1 | "end" | { before: string }): WidgetLayout[] {
  const ordered = orderedWidgets(list);
  const from = ordered.findIndex((w) => w.widgetId === id);
  if (from < 0) return [...list];
  let target: number;
  if (typeof to === "number") target = from + to;
  else if (to === "end") target = ordered.length - 1;
  else {
    target = ordered.findIndex((w) => w.widgetId === to.before);
    if (target < 0) return [...list];
    if (target > from) target -= 1;
  }
  const pinned = ordered.filter(w => w.pinned).length;
  target = ordered[from]!.pinned ? Math.min(target, pinned - 1) : Math.max(target, pinned);
  if (target < 0 || target >= ordered.length || target === from) return [...list];
  const [item] = ordered.splice(from, 1);
  ordered.splice(target, 0, item!);
  return renumber(ordered);
}

export function resizeWidget(list: readonly WidgetLayout[], id: string, span: number): WidgetLayout[] {
  if (!Number.isFinite(span)) return [...list];
  const s = Math.min(3, Math.max(1, Math.round(span))) as 1 | 2 | 3;
  return list.map((w) => (w.widgetId === id ? { ...w, gridSpan: s } : w));
}

export function toggleWidget(list: readonly WidgetLayout[], id: string, key: "collapsed" | "pinned"): WidgetLayout[] {
  return list.map((w) => (w.widgetId === id ? { ...w, [key]: !w[key] } : w));
}

/** Add one widget of a type (one of each). With `before`, it lands where it was dropped, below any pinned widgets. */
export function addWidget(list: readonly WidgetLayout[], type: WidgetType, at?: { before: string }): WidgetLayout[] {
  if (list.some((w) => w.type === type) || list.length >= 24) return [...list];
  const span: 1 | 2 = type === "team_workload" || type === "timetable" ? 2 : 1;
  const item: WidgetLayout = { widgetId: `w-${type.replace(/_/g, "-")}`, type, order: list.length, gridSpan: span, collapsed: false, settings: {} };
  const ordered = orderedWidgets(list);
  const firstUnpinned = ordered.findIndex((w) => !w.pinned);
  let index = at ? ordered.findIndex((w) => w.widgetId === at.before) : ordered.length;
  if (index < 0) index = ordered.length;
  if (firstUnpinned >= 0 && index < firstUnpinned) index = firstUnpinned;
  if (firstUnpinned < 0) index = ordered.length;
  ordered.splice(index, 0, item);
  return renumber(ordered);
}

export const WIDGET_ROW_PX = 40;
const MIN_HEIGHT = 160;
const MAX_HEIGHT = 1200;

/** Fixed body height in pixels (snapped to 40 px rows), or null for automatic height. */
export function setWidgetHeight(list: readonly WidgetLayout[], id: string, px: number | null): WidgetLayout[] {
  if (px !== null && !Number.isFinite(px)) return [...list];
  return list.map((w) => {
    if (w.widgetId !== id) return w;
    const { h: _old, ...rest } = w.settings;
    if (px === null) return { ...w, settings: rest };
    const h = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(px / WIDGET_ROW_PX) * WIDGET_ROW_PX));
    return { ...w, settings: { ...rest, h } };
  });
}

export function removeWidget(list: readonly WidgetLayout[], id: string): WidgetLayout[] {
  return renumber(orderedWidgets(list).filter((w) => w.widgetId !== id));
}

export function updateWidgetSettings(list: readonly WidgetLayout[], id: string, settings: WidgetLayout["settings"]): WidgetLayout[] {
  return list.map((w) => (w.widgetId === id ? { ...w, settings } : w));
}
