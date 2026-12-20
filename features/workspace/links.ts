import type { TimelineItem } from "@/core/domain/selectors";
import type { AppMode, WorkspaceSnapshot } from "@/core/domain/types";
import { resolveDeepLink } from "@/core/routes";

/** In-app destination for a timeline item, or null when the item has no page of its own (commitments). */
export function hrefForTarget(target: TimelineItem["target"], ws: WorkspaceSnapshot, mode: AppMode = ws.mode): string | null {
  const { type, id } = target;
  if (type === "commitment") return null;
  const link = resolveDeepLink(mode, { type, id }, ws);
  return link.ok ? link.href : null;
}
