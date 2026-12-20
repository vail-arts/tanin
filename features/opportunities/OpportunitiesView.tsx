"use client";

import { useState } from "react";
import { TOOL_SUGGESTIONS } from "@/core/commands";
import { formatDateTime, toMs } from "@/core/domain/time";
import type { Opportunity, WorkspaceSnapshot } from "@/core/domain/types";
import { isSafeExternalUrl } from "@/core/routes";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Field, localInputToIso, Select, TextInput } from "@/features/ui/forms";
import { useNow } from "@/features/workspace/hooks";
import { Icon } from "@/features/workspace/Icon";
import { newId } from "@/features/workspace/runAction";
import { buttonClass, Empty, Notice, PageHeader, Panel, Status } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";

const VERIFY = {
  verified: { tone: "success", label: "Verified source" },
  manual: { tone: "neutral", label: "Added by you" },
  unverified: { tone: "warning", label: "Not verified" },
} as const;
const KIND_LABEL: Record<Opportunity["kind"], string> = { hackathon: "Hackathon", competition: "Competition", olympiad: "Olympiad", workshop: "Workshop", other: "Other" };
const TOOL_LABEL: Record<string, string> = { coding: "Coding", revision: "Revision", research: "Research", math: "Maths", slides: "Slides", collaboration: "Working together" };

export function OpportunitiesView() {
  const [adding, setAdding] = useState(false);
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title="Opportunities"
        description="Hackathons, olympiads and competitions you are tracking, each with its source. TANIN does not search the web for these."
        actions={
          <button type="button" className={buttonClass("primary", "sm")} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            <Icon name={adding ? "minus" : "plus"} className="size-4" /> {adding ? "Close" : "Save one"}
          </button>
        }
      />
      <WorkspaceGate>
        {(ws, adapter) => (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              {adding ? <AddOpportunity ws={ws} adapter={adapter} onDone={() => setAdding(false)} /> : null}
              <OpportunityList ws={ws} adapter={adapter} />
            </div>
            <ToolShelf />
          </div>
        )}
      </WorkspaceGate>
    </div>
  );
}

function OpportunityList({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const now = useNow();
  const { run, error, busy } = useMutation();
  if (now === null) return null;
  const items = ws.opportunities
    .filter((o) => o.ownerId === ws.currentUserId)
    .sort((a, b) => (a.registrationDeadline ? toMs(a.registrationDeadline) : Infinity) - (b.registrationDeadline ? toMs(b.registrationDeadline) : Infinity));
  if (items.length === 0) return <Empty>Nothing saved yet. Paste the official link of a hackathon or competition to track its deadline.</Empty>;
  return (
    <>
      {error ? <Notice tone="risk">{error}</Notice> : null}
      <ul className="flex flex-col gap-3">
        {items.map((o) => {
          const closed = o.registrationDeadline !== undefined && toMs(o.registrationDeadline) < now;
          return (
            <li key={o.id} id={`item-${o.id}`} className={`rounded-2xl border bg-surface p-4 ${o.status === "submitted" ? "border-line" : "border-ink"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{o.title}</h2>
                  <Status tone={VERIFY[o.verification].tone}>{VERIFY[o.verification].label}</Status>
                  {o.sample ? <Status tone="neutral">Sample</Status> : null}
                  {o.status === "submitted" ? <Status tone="success" icon="check">Registered</Status> : null}
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className={buttonClass("secondary", "sm")}
                    disabled={busy}
                    onClick={() => void run(() => adapter.update("opportunities", o.id, { status: o.status === "saved" ? "submitted" : "saved" }))}
                  >
                    {o.status === "saved" ? "I registered" : "Undo"}
                  </button>
                  <button type="button" className="grid size-9 place-items-center rounded-xl text-muted hover:text-ink" aria-label={`Delete ${o.title}`} disabled={busy} onClick={() => void run(() => adapter.remove("opportunities", o.id))}>
                    <Icon name="trash" className="size-4" />
                  </button>
                </div>
              </div>
              <dl className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
                <dt className="text-muted">Type</dt>
                <dd>{KIND_LABEL[o.kind]}</dd>
                <dt className="text-muted">Eligibility</dt>
                <dd>{o.eligibility || "Not stated"}</dd>
                <dt className="text-muted">Format</dt>
                <dd>{o.mode === "unknown" ? "Not stated" : o.mode[0]!.toUpperCase() + o.mode.slice(1)}</dd>
                {o.registrationDeadline ? (
                  <>
                    <dt className="text-muted">Registration closes</dt>
                    <dd className={`font-mono text-xs leading-5 ${closed ? "line-through" : ""}`}>{formatDateTime(o.registrationDeadline, ws.timeZone)}{closed ? " (closed)" : ""}</dd>
                  </>
                ) : null}
                {o.eventDate ? (
                  <>
                    <dt className="text-muted">Event</dt>
                    <dd className="font-mono text-xs leading-5">{formatDateTime(o.eventDate, ws.timeZone)}</dd>
                  </>
                ) : null}
              </dl>
              {isSafeExternalUrl(o.sourceUrl) ? (
                <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-4">
                  Open source page <Icon name="external" className="size-4" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function AddOpportunity({ ws, adapter, onDone }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<Opportunity["kind"]>("hackathon");
  const [mode, setMode] = useState<Opportunity["mode"]>("unknown");
  const [eligibility, setEligibility] = useState("");
  const [deadline, setDeadline] = useState("");
  const { run, error, setError, busy } = useMutation();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSafeExternalUrl(url.trim())) return setError("Paste the official https:// link so you can check the details later.");
    const registrationDeadline = deadline ? localInputToIso(deadline, ws.timeZone) : null;
    if (deadline && !registrationDeadline) return setError("That date is not valid.");
    const ok = await run(() =>
      adapter.create("opportunities", {
        id: newId("opp"),
        ownerId: ws.currentUserId,
        title: title.trim(),
        kind,
        sourceUrl: url.trim(),
        // Anything a student types in is their own record, not a verified listing.
        verification: "manual",
        mode,
        eligibility: eligibility.trim(),
        ...(registrationDeadline ? { registrationDeadline } : {}),
        status: "saved",
        sample: false,
      }),
    );
    if (ok) onDone();
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="tn-ruled grid gap-3 rounded-2xl border border-dashed border-ink bg-surface p-4 sm:grid-cols-2">
      <Field label="Name" className="sm:col-span-2">{(id) => <TextInput id={id} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} required />}</Field>
      <Field label="Official link" hint="https only" className="sm:col-span-2">{(id, d) => <TextInput id={id} aria-describedby={d} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="https://" />}</Field>
      <Field label="Type">
        {(id) => (
          <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Opportunity["kind"])}>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Format">
        {(id) => (
          <Select id={id} value={mode} onChange={(e) => setMode(e.target.value as Opportunity["mode"])}>
            <option value="unknown">Not sure</option>
            <option value="online">Online</option>
            <option value="offline">In person</option>
            <option value="hybrid">Hybrid</option>
          </Select>
        )}
      </Field>
      <Field label="Who can enter?" hint="Optional">{(id, d) => <TextInput id={id} aria-describedby={d} value={eligibility} maxLength={300} onChange={(e) => setEligibility(e.target.value)} />}</Field>
      <Field label="Registration closes" hint="Optional">{(id, d) => <TextInput id={id} aria-describedby={d} type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />}</Field>
      {error ? <div className="sm:col-span-2"><Notice tone="risk">{error}</Notice></div> : null}
      <div className="sm:col-span-2"><button type="submit" className={buttonClass("primary", "sm")} disabled={busy || !title.trim()}>Save</button></div>
    </form>
  );
}

function ToolShelf() {
  return (
    <Panel title="Tools worth a look">
      <p className="mb-4 text-sm text-muted">Each tool opens in a new tab. Your TANIN workspace stays private.</p>
      <dl className="flex flex-col gap-4">
        {Object.entries(TOOL_SUGGESTIONS).map(([cat, tools]) => (
          <div key={cat}>
            <dt className="text-xs font-semibold">{TOOL_LABEL[cat] ?? cat}</dt>
            <dd>
              <ul className="mt-2 flex flex-col gap-2">
                {tools.filter((t) => isSafeExternalUrl(t.url)).map((t) => (
                  <li key={t.name + t.url} className="flex items-center gap-3 text-sm">
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${buttonClass("secondary", "sm")} h-10 w-28 shrink-0 hover:-translate-y-px hover:shadow-hard focus-visible:shadow-hard`}
                    >
                      <span className="flex-1 text-left">{t.name}</span>
                      <Icon name="external" className="size-3.5 shrink-0" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                    <span className="min-w-0 text-muted">{t.why}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
