"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { handleCommand, type CommandIntent } from "@/core/commands";
import type { BopsSettings, CommandResult, WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { BopsAvatar, type AvatarMood, type BopsSprite } from "@/features/bops/Avatar";
import { PixelReveal } from "@/features/bops/PixelReveal";
import { ONBOARDING_SEEN_KEY } from "@/features/settings/SettingsView";

const TRY: { label: string; intent: CommandIntent }[] = [
  { label: "What do I have today?", intent: "SHOW_TODAY" },
  { label: "What's my next deadline?", intent: "DEADLINE" },
  { label: "Am I overloaded?", intent: "SHOW_WORKLOAD" },
];
const COLORS: BopsSettings["color"][] = ["ink", "graphite", "stone", "sage"];
const WEAR: BopsSettings["accessory"][] = ["none", "hat", "beanie", "glasses", "headphones", "scarf", "bowtie"];
const WEAR_LABEL: Record<BopsSettings["accessory"], string> = { none: "Nothing", hat: "Hat", beanie: "Beanie", glasses: "Glasses", headphones: "Headphones", scarf: "Scarf", bowtie: "Bow tie" };

type Stage = "hello" | "demo" | "style" | "dock";

/**
 * First meeting with BOPS after the workspace is created. Every answer here comes from the real command handler
 * running on the student's new workspace; nothing is scripted. Skippable at every step.
 */
export function BopsIntro({ ws: initial, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const router = useRouter();
  const [ws, setWs] = useState(initial);
  const [stage, setStage] = useState<Stage>("hello");
  const [mood, setMood] = useState<AvatarMood>("celebrate");
  const [answer, setAnswer] = useState<CommandResult | null>(null);
  const [answerKey, setAnswerKey] = useState(0);
  const avatarRef = useRef<HTMLDivElement>(null);
  const sprite = useRef<BopsSprite | null>(null);

  const reply = useRef<number | undefined>(undefined);
  const dock = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    window.clearTimeout(reply.current);
    window.clearTimeout(dock.current);
  }, []);

  // BOPS's arrival, using beats from its original TAIVYN entrance: two blinks, a look left and right, a hop and a wave.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const beats: [number, (s: BopsSprite) => void][] = [
      [250, (s) => s.blink(2)],
      [800, (s) => s.look(-1, 0, 450)],
      [1250, (s) => s.look(1, 0, 450)],
      [1800, (s) => s.react("hop")],
      [2300, (s) => s.react("wave")],
    ];
    const ids = beats.map(([ms, fn]) => window.setTimeout(() => sprite.current && fn(sprite.current), ms));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, []);
  const [fly, setFly] = useState<React.CSSProperties | undefined>(undefined);
  const name = ws.profiles.find((p) => p.id === ws.currentUserId)?.displayName ?? "there";
  const settings = ws.bopsSettings;
  const BIG = 132; // 3 × the 44-pixel grid

  const ask = (intent: CommandIntent) => {
    setMood("processing");
    setAnswer(null);
    // A short beat so the "thinking" pose is visible; the answer itself is computed locally and instantly.
    window.clearTimeout(reply.current);
    reply.current = window.setTimeout(() => {
      const res = handleCommand({ intent }, { mode: ws.mode, actingUserId: ws.currentUserId, now: new Date().toISOString(), workspace: ws });
      setAnswer(res);
      setAnswerKey((k) => k + 1);
      setMood(res.kind === "error" ? "concern" : "responding");
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);
  };

  const style = async (patch: Partial<BopsSettings>) => {
    const res = await adapter.updateSettings({ bopsSettings: { ...settings, ...patch } });
    if (res.ok) setWs(res.value);
  };

  const finish = async () => {
    try {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, "1");
    } catch {
      // not critical
    }
    // BOPS docks bottom-right, which is exactly where the workspace companion starts.
    await adapter.updateSettings({ bopsSettings: { ...settings, position: { x: 1, y: 1 }, minimized: false } });
    const el = avatarRef.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduce) return router.push("/app");
    setStage("dock");
    // As in TAIVYN, BOPS grows wings and flies into its corner.
    sprite.current?.setForm("bird");
    sprite.current?.setFlap(16);
    const r = el.getBoundingClientRect();
    const target = 64;
    const mobile = window.innerWidth < 768;
    const tx = window.innerWidth - 16 - target - r.left;
    const ty = window.innerHeight - 16 - target - (mobile ? 76 : 0) - r.top;
    setFly({ transform: `translate(${tx}px, ${ty}px) scale(${target / r.width})`, transformOrigin: "0 0", transition: "transform 720ms cubic-bezier(.6,-0.05,.25,1)" });
    window.clearTimeout(reply.current);
    window.clearTimeout(dock.current);
    dock.current = window.setTimeout(() => router.push("/app"), 760);
  };

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-5 pb-20 text-center">
      <div ref={avatarRef} style={fly} className="relative z-10 tn-pop">
        <BopsAvatar ref={sprite} settings={settings} size={BIG} mood={mood} followPointer />
      </div>

      <div className={`mt-6 flex w-full flex-col items-center transition-opacity duration-300 ${stage === "dock" ? "opacity-0" : "opacity-100"}`} aria-live="polite">
        {stage === "hello" ? (
          <>
            <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold tracking-tight">Hi {name}. I&apos;m BOPS.</h1>
            <p className="mt-3 max-w-[46ch] text-[#4a4d52]">
              I sit in the corner of your desk. I keep track of deadlines, timers, reminders, exams and your team&apos;s workload, and I speak up when something needs you.
            </p>
            <p className="mt-2 max-w-[46ch] text-sm text-[#6b6f76]">{ws.mode === "live" ? "I use your synced workspace to answer typed commands." : "I only read your workspace in this browser. No AI service, no camera, nothing sent anywhere."}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => (setStage("demo"), setMood("idle"))} className="inline-flex min-h-12 items-center rounded-xl bg-[#101010] px-6 text-sm font-medium text-white">Show me</button>
              <button type="button" onClick={() => void finish()} className="inline-flex min-h-12 items-center rounded-xl border border-[#101010] px-6 text-sm font-medium">Skip to my desk</button>
            </div>
          </>
        ) : stage === "demo" ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">Ask me something</h1>
            <p className="mt-2 max-w-[46ch] text-sm text-[#4a4d52]">On your desk, press and hold me to talk, or tap me and type. Try one of these on your new workspace:</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {TRY.map((t) => (
                <button key={t.intent} type="button" onClick={() => ask(t.intent)} disabled={mood === "processing"} className="min-h-11 rounded-full border border-[#101010] bg-white px-4 text-sm hover:bg-[#101010] hover:text-white disabled:opacity-50">
                  {t.label}
                </button>
              ))}
            </div>
            <div className="mt-5 min-h-24 w-full max-w-md">
              {mood === "processing" ? (
                <p className="sr-only" role="status">Thinking</p>
              ) : answer ? (
                <div key={answerKey} data-testid="bops-intro-answer" className="relative rounded-xl border-2 border-[#101010] bg-white p-4 text-left text-sm shadow-[3px_3px_0_0_#101010]">
                  <p>{answer.message}</p>
                  <PixelReveal cols={12} rows={4} />
                </div>
              ) : null}
            </div>
            <button type="button" onClick={() => (setStage("style"), setMood("idle"))} className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-[#101010] px-6 text-sm font-medium text-white">Next</button>
          </>
        ) : stage === "style" ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">Make me yours</h1>
            <fieldset className="mt-5">
              <legend className="mb-2 text-sm font-medium">Colour</legend>
              <div className="flex flex-wrap justify-center gap-2">
                {COLORS.map((c) => (
                  <button key={c} type="button" aria-pressed={settings.color === c} onClick={() => void style({ color: c })} className={`min-h-10 rounded-full border px-4 text-sm capitalize ${settings.color === c ? "border-[#101010] bg-[#101010] text-white" : "border-[#cfd2d6] bg-white"}`}>{c}</button>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-4">
              <legend className="mb-2 text-sm font-medium">Wearing</legend>
              <div className="flex flex-wrap justify-center gap-2">
                {WEAR.map((a) => (
                  <button key={a} type="button" aria-pressed={settings.accessory === a} onClick={() => void style({ accessory: a })} className={`min-h-10 rounded-full border px-4 text-sm ${settings.accessory === a ? "border-[#101010] bg-[#101010] text-white" : "border-[#cfd2d6] bg-white"}`}>{WEAR_LABEL[a]}</button>
                ))}
              </div>
            </fieldset>
            <p className="mt-4 text-xs text-[#6b6f76]">More options, quiet hours and voice are in Settings.</p>
            <button type="button" onClick={() => void finish()} className="mt-7 inline-flex min-h-12 items-center rounded-xl bg-[#101010] px-6 text-sm font-medium text-white">Go to my desk</button>
          </>
        ) : null}
      </div>
    </main>
  );
}
