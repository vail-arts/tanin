import { planCommandAction } from "@/core/commands";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { AdapterError, WorkspaceAdapter } from "@/data/adapter";

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1000;
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}`;
}

/**
 * Run a confirmed command action (from BOPS or a widget) through the adapter. The same schema validation and
 * change events apply as for any form in the UI.
 */
export async function runCommandAction(adapter: WorkspaceAdapter, ws: WorkspaceSnapshot, action: { actionId: string; payload?: Record<string, unknown> }): Promise<{ ok: true } | { ok: false; error: AdapterError }> {
  let ops;
  try {
    ops = planCommandAction(action, ws, Date.now(), newId(action.actionId.includes("timer") || action.actionId.includes("stopwatch") ? "timer" : action.actionId === "create_reminder" ? "rem" : "ptask"));
  } catch (e) {
    return { ok: false, error: { code: "VALIDATION", message: e instanceof Error ? e.message : "That action is not valid." } };
  }
  for (const op of ops) {
    const res = op.op === "create" ? await adapter.create(op.collection, op.record) : await adapter.update(op.collection, op.id, op.patch as never);
    if (!res.ok) return res;
  }
  return { ok: true };
}
