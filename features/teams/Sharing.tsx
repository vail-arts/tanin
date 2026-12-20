"use client";

import { useState } from "react";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import { formatDateTime } from "@/core/domain/time";
import { LIVE_MODE_CONFIGURED, requestLive } from "@/data/live/adapter";
import { activeShare, savedShares, sharedProfile, switchSpace, type Access, type TeamInfo } from "@/data/live/sharing";
import { Field, Modal, TextInput } from "@/features/ui/forms";
import { buttonClass, Notice } from "@/features/workspace/ui";

export const sharingInfo = "This copies your display name, time zone, skills and free slots through the deadline. Later planner changes stay separate. Clearing browser data removes your access.";

export async function enterTeam(ws: WorkspaceSnapshot, team: TeamInfo, code?: string) {
  try {
    const profile = sharedProfile(ws, team.dueAt);
    const res = code
      ? await requestLive<Access>(undefined, "acceptCode", [code, profile, team.dueAt])
      : await requestLive<Access>(undefined, "startTeam", [team, profile]);
    if (!res.ok) return res.error.message;
    switchSpace(res.value);
  } catch (err) {
    return err instanceof DOMException ? "Allow browser storage to save team access." :
      err instanceof Error ? err.message : "Could not open this team.";
  }
}

export function Sharing({ ws }: { ws: WorkspaceSnapshot }) {
  const [code, setCode] = useState("");
  const [team, setTeam] = useState<TeamInfo>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (ws.mode !== "local" || !LIVE_MODE_CONFIGURED) return null;
  const saved = savedShares();
  const submit = async () => {
    setError("");
    if (saved.some(s => s.space === code.split(".")[0])) return setError("Already joined. Open your saved team above.");
    setBusy(true);
    if (team) setError(await enterTeam(ws, team, code) ?? "");
    else {
      const res = await requestLive<TeamInfo>(undefined, "previewCode", [code]);
      if (res.ok) setTeam(res.value);
      else setError(res.error.message);
    }
    setBusy(false);
  };
  return <section className="mb-6 grid gap-3 rounded-2xl border border-dashed border-ink bg-surface p-4 text-sm">
    <h2 className="font-semibold">Shared teams</h2>
    {saved.length > 0 && <div className="flex flex-wrap gap-2">{saved.map(s =>
      <button key={s.space} className={buttonClass("secondary","sm")} onClick={() => switchSpace(s)}>Open {s.name}</button>)}</div>}
    <p>Choose “Share by invitation” in New team, or paste a teammate’s code.</p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <Field label="Invite code">{id => <TextInput id={id} autoComplete="off" value={code} disabled={busy} required maxLength={110}
        onChange={e => { setCode(e.target.value.trim()); setTeam(undefined); setError(""); }} />}</Field>
      {team && <p className="w-full"><strong>{team.name}</strong> · Due {formatDateTime(team.dueAt, ws.timeZone)}. {sharingInfo}</p>}
      <button type="submit" className={buttonClass("primary","sm")} disabled={busy}>{team ? "Accept and join" : "Check invite"}</button>
    </form>
    {error && <Notice tone="risk">{error}</Notice>}
  </section>;
}

export function CodeDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  async function issue() {
    setBusy(true);
    const res = await requestLive<string>(activeShare(), "makeCode");
    if (res.ok) setCode(res.value);
    else setError(res.error.message);
    setBusy(false);
  }
  return <Modal open onClose={onClose} title="Invite a teammate" footer={
    <button className={buttonClass("secondary")} onClick={onClose}>Done</button>}>
    <div className="grid gap-3 text-sm">
      <p>Send the code privately. Anyone with it can join once within 12 hours. Ask them to paste it in Teams on their personal desk.</p>
      {code ? <>
        <textarea aria-label="Private invite code" className="w-full break-all border p-2 font-mono" readOnly rows={4} value={code} onFocus={e => e.target.select()} />
        <button className={buttonClass("primary","sm")} onClick={async () => {
          try { await navigator.clipboard.writeText(code); setCopied(true); }
          catch { setError("Select and copy the code above."); }
        }}>{copied ? "Copied" : "Copy code"}</button>
      </> : <button className={buttonClass("primary","sm")} disabled={busy} onClick={issue}>Generate invite code</button>}
      {error && <Notice tone="risk">{error}</Notice>}
    </div>
  </Modal>;
}
