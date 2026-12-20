import { describe, expect, it } from "vitest";
import { addWidget, DEFAULT_WIDGETS, moveWidget, orderedWidgets, removeWidget, resizeWidget, toggleWidget } from "@/core/layout";
import { WidgetLayoutSchema } from "@/core/domain/schemas";

const base = DEFAULT_WIDGETS;
const ids = (ws: readonly { widgetId: string }[]) => ws.map((w) => w.widgetId);

describe("widget layout operations", () => {
  it("orders by pinned first, then order", () => {
    const pinned = toggleWidget(base, "w-notes", "pinned");
    expect(ids(orderedWidgets(pinned))[0]).toBe("w-notes");
  });

  it("moves a widget earlier or later and renumbers order 0..n", () => {
    const moved = moveWidget(base, "w-deadline", -1);
    expect(ids(orderedWidgets(moved)).slice(0, 2)).toEqual(["w-deadline", "w-today"]);
    expect(orderedWidgets(moved).map((w) => w.order)).toEqual([0, 1, 2, 3]);
    expect(moveWidget(base, "w-today", -1)).toEqual(base);
  });

  it("moves a widget to another widget's slot (drag and drop)", () => {
    const moved = moveWidget(base, "w-notes", { before: "w-today" });
    expect(ids(orderedWidgets(moved))[0]).toBe("w-notes");
  });

  it("clamps width to 1..3 columns", () => {
    expect(resizeWidget(base, "w-today", 5).find((w) => w.widgetId === "w-today")!.gridSpan).toBe(3);
    expect(resizeWidget(base, "w-today", 0).find((w) => w.widgetId === "w-today")!.gridSpan).toBe(1);
  });

  it("adds a widget once per type, removes without touching data, and every result is valid", () => {
    const added = addWidget(base, "timer");
    expect(added.filter((w) => w.type === "timer")).toHaveLength(1);
    expect(addWidget(added, "timer")).toEqual(added);
    const removed = removeWidget(added, "w-today");
    expect(ids(removed)).not.toContain("w-today");
    for (const w of [...added, ...removed]) expect(WidgetLayoutSchema.safeParse(w).success).toBe(true);
  });

  it("collapses and expands", () => {
    const c = toggleWidget(base, "w-today", "collapsed");
    expect(c.find((w) => w.widgetId === "w-today")!.collapsed).toBe(true);
    expect(toggleWidget(c, "w-today", "collapsed").find((w) => w.widgetId === "w-today")!.collapsed).toBe(false);
  });
});

describe("widget library drops", () => {
  it("adds a widget at the drop position, before the widget it was dropped on", async () => {
    const { addWidget: add, orderedWidgets: ordered, DEFAULT_WIDGETS: base } = await import("@/core/layout");
    const next = ordered(add(base, "timer", { before: "w-deadline" }));
    expect(next.map((w) => w.type)).toEqual(["today_plan", "timer", "nearest_deadline", "team_workload", "notes"]);
    expect(next.map((w) => w.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it("keeps pinned widgets above a dropped one", async () => {
    const { addWidget: add, orderedWidgets: ordered, toggleWidget: toggle, DEFAULT_WIDGETS: base } = await import("@/core/layout");
    const pinned = toggle(base, "w-notes", "pinned");
    const next = ordered(add(pinned, "timer", { before: "w-notes" }));
    expect(next[0]!.type).toBe("notes");
  });

  it("sets and clears a widget's height, snapped to whole rows", async () => {
    const { setWidgetHeight, DEFAULT_WIDGETS: base } = await import("@/core/layout");
    const tall = setWidgetHeight(base, "w-notes", 437);
    expect(tall.find((w) => w.widgetId === "w-notes")!.settings.h).toBe(440);
    const auto = setWidgetHeight(tall, "w-notes", null);
    expect(auto.find((w) => w.widgetId === "w-notes")!.settings.h).toBeUndefined();
    expect(setWidgetHeight(base, "w-notes", 20).find((w) => w.widgetId === "w-notes")!.settings.h).toBe(160);
  });
});
