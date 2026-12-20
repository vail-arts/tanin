/**
 * Per-member workload bars. Every bar in a group shares one scale (minutes), so lengths compare directly; before and
 * after panels pass the same `scaleMax`. Numbers are printed next to each bar: assigned, free time, utilisation and
 * overage. Colour is never the only signal: overload also gets an icon and text.
 */
import type { WorkloadMetric } from "@/core/domain/types";
import { Icon } from "@/features/workspace/Icon";

export function scaleFor(...groups: readonly (readonly WorkloadMetric[])[]): number {
  return Math.max(60, ...groups.flat().map((m) => Math.max(m.capacityMinutes, m.assignedMinutes)));
}

export function WorkloadBars({ metrics, nameOf, scaleMax, label }: { metrics: readonly WorkloadMetric[]; nameOf: (id: string) => string; scaleMax: number; label: string }) {
  return (
    <ul className="flex flex-col gap-3.5" aria-label={label}>
      {metrics.map((m) => {
        const cap = (m.capacityMinutes / scaleMax) * 100;
        const used = (Math.min(m.assignedMinutes, m.capacityMinutes) / scaleMax) * 100;
        const over = (m.overloadMinutes / scaleMax) * 100;
        const pct = m.utilisationPercent === null ? null : Math.round(m.utilisationPercent);
        return (
          <li key={m.memberId}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium">{nameOf(m.memberId)}</span>
              <span className="font-mono text-xs text-muted">
                {m.assignedMinutes} / {m.capacityMinutes} min
                {pct === null ? "" : <span className={`ml-2 ${m.overloadMinutes > 0 ? "font-semibold text-risk" : "text-ink"}`}>{pct}%</span>}
              </span>
            </div>
            <div className="relative h-3 w-full" role="img" aria-label={`${nameOf(m.memberId)}: ${m.assignedMinutes} of ${m.capacityMinutes} free minutes assigned${m.overloadMinutes ? `, ${m.overloadMinutes} minutes over` : ""}`}>
              {/* free time as an outlined track; assigned work as solid ink; overage hatched beyond the track */}
              <div className="tn-bar absolute inset-y-0 left-0 rounded-sm border border-line bg-surface" style={{ width: `${cap}%` }} />
              <div className="tn-bar tn-bar-grow absolute inset-y-0 left-0 rounded-sm bg-ink" style={{ width: `${used}%` }} />
              {over > 0 ? (
                <div
                  className="tn-bar absolute inset-y-0 rounded-r-sm border border-risk"
                  style={{ left: `${cap}%`, width: `${over}%`, backgroundImage: "repeating-linear-gradient(135deg, var(--tn-risk) 0 2px, transparent 2px 5px)" }}
                />
              ) : null}
            </div>
            {m.capacityMinutes === 0 ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-warning">
                <Icon name="alert" className="size-3.5" /> No available time{m.assignedMinutes > 0 ? " but work is assigned" : ""}
              </p>
            ) : m.overloadMinutes > 0 ? (
              <p className="mt-1 flex items-center gap-1 text-xs font-medium text-risk">
                <Icon name="alert" className="size-3.5" /> Over by {m.overloadMinutes} min
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
