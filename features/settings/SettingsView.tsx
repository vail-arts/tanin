"use client";

import { useId, useRef, useState } from "react";
import type { BopsSettings, Profile, WorkspaceSnapshot } from "@/core/domain/types";
import type { ThemeMode } from "@/core/theme";
import type { WorkspaceAdapter } from "@/data/adapter";
import { clearShares, switchSpace } from "@/data/live/sharing";
import { LOCAL_STORAGE_KEY } from "@/data/local/seed";
import { AVATAR_SIZE, BopsAvatar } from "@/features/bops/Avatar";
import { checkEntry, checkName, checkSection } from "@/features/onboarding/validate";
import { Field, Select, TextInput } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { useTheme } from "@/features/workspace/ThemeProvider";
import { buttonClass, Notice, PageHeader, Panel } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useMode } from "@/features/workspace/WorkspaceProvider";

export const ONBOARDING_SEEN_KEY = "tanin:onboarding:seen";

const MODES: { value: ThemeMode; label: string; hint: string }[] = [
  { value: "auto", label: "Scheduled", hint: "Dark from 10 PM by default; set your own hours" },
  { value: "light", label: "Light", hint: "Always light" },
  { value: "dark", label: "Dark", hint: "Always dark" },
  { value: "system", label: "Match device", hint: "Follow your device setting" },
];

export function SettingsView() {
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <PageHeader title="Settings" />
      <WorkspaceGate>
        {(ws, adapter) => (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <ProfileSettings key={ws.currentUserId} ws={ws} adapter={adapter} />
            <BopsSettingsPanel ws={ws} adapter={adapter} />
            <ThemeSettings timeZone={ws.timeZone} />
            <NotificationSettings />
            <DataSettings ws={ws} adapter={adapter} />
            <AboutBuild />
          </div>
        )}
      </WorkspaceGate>
    </div>
  );
}

// ---------------------------------------------------------------- profile

function ProfileSettings({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const me = ws.profiles.find((p) => p.id === ws.currentUserId)!;
  const [name, setName] = useState(me.displayName);
  const [classLevel, setClassLevel] = useState(me.classLevel ? String(me.classLevel) : "");
  const [stream, setStream] = useState(me.stream ?? "");
  const [section, setSection] = useState(me.section ?? "");
  const [skills, setSkills] = useState(me.skills);
  const [newSkill, setNewSkill] = useState("");
  const [interests, setInterests] = useState(me.interests.join(", "));
  const [saved, setSaved] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const { run, error, busy } = useMutation();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const tags = interests.split(",").map(s => s.trim()).filter(Boolean);
    const invalid = (name.trim() !== me.displayName ? checkName(name) : null) ?? checkSection(section);
    if (invalid) return setIssue(invalid);
    if (tags.length > 20 || new Set(tags.map(t => t.normalize("NFKC").toLowerCase())).size !== tags.length)
      return setIssue("Choose up to 20 different interests.");
    if (newSkill.trim()) return setIssue("Add the skill or clear its name before saving.");
    setIssue(null);
    const patch: Partial<Omit<Profile, "id">> = {
      displayName: name.trim(),
      ...(classLevel ? { classLevel: Number(classLevel) as 11 | 12 } : { classLevel: undefined }),
      stream: stream.trim() || undefined,
      section: section.trim() || undefined,
      skills,
      interests: tags,
    };
    if (await run(() => adapter.update("profiles", me.id, patch))) setSaved(true);
  };
  const addSkill = () => {
    const n = newSkill.trim();
    const invalid = checkEntry(n, skills.map(s => s.name), "skill", 80);
    if (invalid || skills.length >= 40) return setIssue(invalid ?? "Keep up to 40 skills.");
    setIssue(null);
    setSaved(false);
    const catalog = ws.profiles.flatMap(p => p.skills);
    const known = catalog.find(s => s.name.toLowerCase() === n.toLowerCase());
    const base = "skill-" + (n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom");
    let id = known?.id ?? base;
    for (let i = 2; skills.some(s => s.id === id) || (!known && catalog.some(s => s.id === id)); i++) id = base + "-" + i;
    setSkills([...skills, { id, name: n, level: 3 }]);
    setNewSkill("");
  };

  return (
    <Panel title="Your profile">
      <form onChange={() => { setSaved(false); setIssue(null); }} onSubmit={(e) => void save(e)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <TextInput id={id} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required />}</Field>
        <Field label="Class">
          {(id) => (
            <Select id={id} disabled={ws.mode === "live"} value={classLevel} onChange={(e) => setClassLevel(e.target.value)}>
              <option value="">Not set</option>
              <option value="11">Class 11</option>
              <option value="12">Class 12</option>
            </Select>
          )}
        </Field>
        <Field label="Stream">{(id) => <TextInput id={id} readOnly={ws.mode === "live"} value={stream} maxLength={60} onChange={(e) => setStream(e.target.value)} placeholder="Science" />}</Field>
        <Field label="Section">{(id) => <TextInput id={id} readOnly={ws.mode === "live"} value={section} maxLength={20} onChange={(e) => setSection(e.target.value)} />}</Field>
        {ws.mode === "live" && <p className="text-sm text-muted sm:col-span-2">Team invites do not grant school or class membership.</p>}
        <Field label="Interests" hint="Separate with commas">{(id, d) => <TextInput id={id} aria-describedby={d} value={interests} onChange={(e) => setInterests(e.target.value)} />}</Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-sm font-medium">Skills</legend>
          <p className="mb-2 text-xs text-muted">Self-reported, 1 to 5. Teammates see these and the workload planner uses them to match tasks.</p>
          <ul className="flex flex-col gap-1.5">
            {skills.map((s, i) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-28 flex-1 text-sm">{s.name}</span>
                <span role="radiogroup" aria-label={`${s.name} level`} className="flex gap-1">
                  {([1, 2, 3, 4, 5] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={s.level === n}
                      aria-label={`Level ${n}`}
                      onClick={() => setSkills(skills.map((x, j) => (j === i ? { ...x, level: n } : x)))}
                      className="grid size-8 place-items-center"
                    >
                      <span className={`size-3.5 rounded-full border-2 border-ink ${n <= s.level ? "bg-ink" : ""}`} />
                    </button>
                  ))}
                </span>
                <button type="button" className="grid size-8 place-items-center text-muted hover:text-ink" aria-label={`Remove ${s.name}`} onClick={() => setSkills(skills.filter((_, j) => j !== i))}>
                  <Icon name="close" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <label className="sr-only" htmlFor="new-skill">New skill</label>
            <TextInput id="new-skill" value={newSkill} maxLength={80} placeholder="Add a skill" onChange={(e) => setNewSkill(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addSkill())} />
            <button type="button" className={buttonClass("secondary", "sm")} onClick={addSkill} disabled={!newSkill.trim() || skills.length >= 40}>Add</button>
          </div>
        </fieldset>
        {issue ? <div role="alert" className="sm:col-span-2 text-sm text-risk">{issue}</div> : null}
        {error ? <div className="sm:col-span-2"><Notice tone="risk">{error}</Notice></div> : null}
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" className={buttonClass("primary", "sm")} disabled={busy}>Save profile</button>
          {saved ? <p role="status" className="text-sm text-muted">Saved.</p> : null}
        </div>
      </form>
    </Panel>
  );
}

// ---------------------------------------------------------------- BOPS

const COLORS: { value: BopsSettings["color"]; label: string }[] = [
  { value: "ink", label: "Ink" },
  { value: "graphite", label: "Graphite" },
  { value: "stone", label: "Stone" },
  { value: "sage", label: "Sage" },
];
const ACCESSORIES: { value: BopsSettings["accessory"]; label: string }[] = [
  { value: "none", label: "None" },
  { value: "hat", label: "Hat" },
  { value: "glasses", label: "Glasses" },
  { value: "headphones", label: "Headphones" },
  { value: "beanie", label: "Beanie" },
  { value: "scarf", label: "Scarf" },
  { value: "bowtie", label: "Bow tie" },
];

function Segmented<T extends string>({ legend, value, options, onChange }: { legend: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.value} className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-line px-3 text-sm has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-surface has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus">
            <input type="radio" name={name} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function BopsSettingsPanel({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const s = ws.bopsSettings;
  const { run, error } = useMutation();
  const save = (patch: Partial<BopsSettings>) => void run(() => adapter.updateSettings({ bopsSettings: { ...s, ...patch } }));
  return (
    <Panel title="BOPS">
      <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
        <div className="tn-ruled grid min-h-36 place-items-center rounded-2xl border border-dashed border-ink px-6 sm:row-span-2">
          <BopsAvatar settings={s} size={AVATAR_SIZE[s.size]} mood="idle" followPointer />
        </div>
        <div className="flex flex-col gap-4">
          <Segmented legend="Colour" value={s.color} options={COLORS} onChange={(color) => save({ color })} />
          <Segmented legend="Wearing" value={s.accessory} options={ACCESSORIES} onChange={(accessory) => save({ accessory })} />
          <Segmented legend="Style" value={s.variant ?? "boy"} options={[{ value: "boy", label: "Tuft" }, { value: "girl", label: "Bow" }]} onChange={(variant) => save({ variant })} />
          <Segmented legend="Size" value={s.size} options={[{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }]} onChange={(size) => save({ size })} />
          <Segmented legend="Tone" value={s.tone} options={[{ value: "calm", label: "Calm" }, { value: "playful", label: "Playful" }, { value: "focused", label: "Focused" }]} onChange={(tone) => save({ tone })} />
          <Segmented legend="Movement" value={s.motion} options={[{ value: "full", label: "Full" }, { value: "reduced", label: "Gentle" }, { value: "static", label: "Still" }]} onChange={(motion) => save({ motion })} />
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-3 border-t border-dashed border-line pt-4">
        <label className="flex min-h-10 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5" checked={s.voiceEnabled} onChange={(e) => save({ voiceEnabled: e.target.checked })} />
          <span>
            Press and hold to talk
            <span className="block text-xs text-muted">Your browser may send speech to its recognition service. Typing always works.</span>
          </span>
        </label>
        <QuietHours value={s.quietHours} onChange={(quietHours) => save(quietHours ? { quietHours } : { quietHours: undefined })} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => save({ position: { x: 1, y: 1 }, minimized: false, hidden: false })}>
            <Icon name="refresh" className="size-4" /> Put BOPS back in the corner
          </button>
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => save({ hidden: !s.hidden })} aria-pressed={!s.hidden}>
            {s.hidden ? "Show BOPS" : "Hide BOPS everywhere"}
          </button>
        </div>
      </div>
      {error ? <div className="mt-3"><Notice tone="risk">{error}</Notice></div> : null}
    </Panel>
  );
}

function QuietHours({ value, onChange }: { value: BopsSettings["quietHours"]; onChange: (v: BopsSettings["quietHours"]) => void }) {
  const [start, setStart] = useState(value?.start ?? "22:00");
  const [end, setEnd] = useState(value?.end ?? "07:00");
  const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  return (
    <fieldset className="flex flex-wrap items-end gap-3">
      <legend className="sr-only">Quiet hours</legend>
      <label className="flex min-h-10 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5" checked={value !== undefined} onChange={(e) => onChange(e.target.checked ? { start, end } : undefined)} />
        <span>
          Quiet hours
          <span className="block text-xs text-muted">No pop-up nudges. Everything still lands in Notifications.</span>
        </span>
      </label>
      {value ? (
        <>
          <label className="text-xs">
            From
            <input type="time" value={start} onChange={(e) => { setStart(e.target.value); if (ok(e.target.value)) onChange({ start: e.target.value, end }); }} className="ml-2 min-h-9 rounded-xl border border-line bg-surface px-2 font-mono text-sm" />
          </label>
          <label className="text-xs">
            Until
            <input type="time" value={end} onChange={(e) => { setEnd(e.target.value); if (ok(e.target.value)) onChange({ start, end: e.target.value }); }} className="ml-2 min-h-9 rounded-xl border border-line bg-surface px-2 font-mono text-sm" />
          </label>
        </>
      ) : null}
    </fieldset>
  );
}

// ---------------------------------------------------------------- theme

function ThemeSettings({ timeZone }: { timeZone: string }) {
  const { preference, resolved, setPreference } = useTheme();
  const dayId = useId();
  const nightId = useId();
  const update = (patch: Partial<typeof preference>) => setPreference({ ...preference, timeZone, ...patch });
  return (
    <Panel title="Appearance">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Theme</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {MODES.map((m) => (
            <label key={m.value} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-line px-3 py-2.5 has-[:checked]:border-ink has-[:checked]:shadow-hard">
              <input type="radio" name="theme-mode" value={m.value} checked={preference.mode === m.value} onChange={() => update({ mode: m.value })} className="mt-1 size-4 accent-[var(--tn-text)]" />
              <span>
                <span className="block text-sm font-medium">{m.label}</span>
                <span className="block text-xs text-muted">{m.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {preference.mode === "auto" ? (
        <div className="mt-4 flex flex-wrap gap-4">
          <div>
            <label htmlFor={dayId} className="mb-1 block text-sm font-medium">Light from</label>
            <input id={dayId} type="time" value={preference.dayStart} onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && update({ dayStart: e.target.value })} className="min-h-10 rounded-xl border border-line bg-surface px-3 font-mono text-sm" />
          </div>
          <div>
            <label htmlFor={nightId} className="mb-1 block text-sm font-medium">Dark from</label>
            <input id={nightId} type="time" value={preference.nightStart} onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && update({ nightStart: e.target.value })} className="min-h-10 rounded-xl border border-line bg-surface px-3 font-mono text-sm" />
          </div>
        </div>
      ) : null}
      <p className="mt-3 text-xs text-muted" role="status">
        Showing the {resolved} theme. {preference.mode === "auto" ? `The schedule uses ${preference.timeZone ?? "your device's"} time.` : null}
      </p>
    </Panel>
  );
}

// ---------------------------------------------------------------- notifications

function NotificationSettings() {
  return (
    <Panel title="Notifications">
      <ul className="flex flex-col gap-2 text-sm">
        <li className="flex items-start gap-2"><Icon name="check" className="mt-0.5 size-4 shrink-0" /> In-app notifications are on: invitations, plan changes, overloads, due tasks, upcoming exams, timers and reminders.</li>
        <li className="flex items-start gap-2"><Icon name="info" className="mt-0.5 size-4 shrink-0 text-muted" /> <span className="text-muted">Email and push are not available in this build. They need a configured server, and nothing here sends them.</span></li>
        <li className="flex items-start gap-2"><Icon name="info" className="mt-0.5 size-4 shrink-0 text-muted" /> <span className="text-muted">Use BOPS quiet hours above to stop pop-up nudges at night.</span></li>
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- data

function DataSettings({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const mode = useMode();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const isDemo = mode === "demo";

  const exportData = () => {
    const blob = new Blob([JSON.stringify(ws, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tanin-${isDemo ? "demo" : "workspace"}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const confirm = async () => {
    if (isDemo) {
      const res = await adapter.reset();
      dialogRef.current?.close();
      setMessage(res.ok ? "Sample data restored." : `Reset failed: ${res.error.message}`);
      return;
    }
    try {
      clearShares();
      window.localStorage.removeItem(LOCAL_STORAGE_KEY);
      window.localStorage.removeItem(ONBOARDING_SEEN_KEY);
    } catch {
      // Storage unavailable: nothing was saved, so there is nothing to delete.
    }
    window.location.assign("/onboarding");
  };

  return (
    <Panel title={isDemo ? "Demo data" : "Your data"}>
      <p className="text-sm">
        {isDemo
          ? "This workspace uses made-up sample people and stays in this browser. Nothing is sent to a server."
          : mode === "live" ? "This team syncs online. Clearing site data loses your access on this browser." : "Your workspace is saved in this browser only. It is not backed up, and clearing site data removes it. Download a copy to keep one."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass("secondary", "sm")} onClick={exportData}>Download a copy (JSON)</button>
        {mode === "live" ? <button type="button" className={buttonClass("secondary", "sm")} onClick={() => switchSpace()}>Back to personal workspace</button> : <button type="button" className={buttonClass("destructive", "sm")} onClick={() => dialogRef.current?.showModal()}>
          {isDemo ? "Reset demo data" : "Delete and start over"}
        </button>}
        {message ? <p role="status" className="text-sm">{message}</p> : null}
      </div>
      <dialog ref={dialogRef} aria-labelledby="reset-title" className="m-auto w-[min(28rem,92vw)] rounded-2xl border border-ink bg-surface p-0 text-ink backdrop:bg-black/40">
        <div className="p-5">
          <h2 id="reset-title" className="text-lg font-semibold">{isDemo ? "Reset demo data?" : "Delete your workspace?"}</h2>
          <p className="mt-2 text-sm text-muted">
            {isDemo
              ? "Your changes to the sample workspace are replaced with the original sample data. Theme settings are kept."
              : "Your personal data and saved team access will be removed from this browser. Shared teams remain online. This cannot be undone."}
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass("secondary")} onClick={() => dialogRef.current?.close()} autoFocus>Cancel</button>
            <button type="button" className={buttonClass(isDemo ? "primary" : "destructive")} onClick={() => void confirm()}>{isDemo ? "Reset demo data" : "Delete everything"}</button>
          </div>
        </div>
      </dialog>
    </Panel>
  );
}

function AboutBuild() {
  const mode = useMode();
  return (
    <Panel title="About this build">
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
        <li>TANIN by TANENT. Planning uses a built-in workload algorithm.</li>
        <li>The wordmark is drawn from the letter outlines of TANENT&apos;s TAIVYN project.</li>
        <li>BOPS is the original pixel character from TAIVYN, drawn in code, with new colours and accessories.</li>
        <li>{mode === "live" ? "Team changes sync online. Access is saved on this browser." : mode === "demo" ? "Sample data stays in this browser." : "This workspace is saved on this device only."}</li>
      </ul>
    </Panel>
  );
}
