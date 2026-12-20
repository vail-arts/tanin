"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { createDemoAdapter } from "@/data/demo/adapter";
import { getBrowserStorage } from "@/data/demo/storage";
import { createLocalWorkspace, LOCAL_STORAGE_KEY, type OnboardingAnswers } from "@/data/local/seed";
import { AnimatedText } from "@/features/ui/AnimatedText";
import { SketchUnderline } from "@/features/ui/sketch";
import { Wordmark } from "@/features/workspace/ui";
import { BopsIntro } from "./BopsIntro";
import { PixelTransition } from "./PixelTransition";
import { type Draft, StepAbout, StepReview, StepSkills, StepSubjects, StepTime } from "./steps";
import { stepErrors, summary, todayIn } from "./validate";

const STEPS = [
  { title: "About you", hint: "Just enough to set up your desk." },
  { title: "Your subjects", hint: "So exams, chapters and study time line up." },
  { title: "Skills and interests", hint: "Used to match you with the right team tasks." },
  { title: "Your week", hint: "Busy times stay private. Free times are offered to your teams." },
  { title: "Check and create", hint: "You can change any of this later." },
] as const;

function initialDraft(): Draft {
  let tz = "Asia/Kolkata";
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz;
  } catch {
    // keep the default
  }
  return {
    displayName: "",
    timeZone: tz,
    subjects: [],
    chapters: [],
    skills: [],
    interests: [],
    // Nothing is assumed: the student adds their own school hours, commitments and free time.
    freeTime: [],
    commitments: [],
    exams: [],
  };
}

type Phase = { kind: "wipe" } | { kind: "returning" } | { kind: "form" } | { kind: "intro"; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter };

import { AccountGate, type Placement } from "../workspace/AccountGate";
import { createLiveAdapter, requestLive } from "@/data/live/adapter";

export function Onboarding() {
  return <AccountGate onboarding>{(actor, invitation, placement)=><Setup actor={actor} invitation={invitation} placement={placement}/>}</AccountGate>;
}

function Setup({actor,invitation,placement}:{actor:string;invitation:string;placement?:Placement}) {
  const [phase, setPhase] = useState<Phase>({ kind: "wipe" });
  const [step, setStep] = useState(0);
  // Steps slide in the direction of travel.
  const lastStep = useRef(0);
  const stepDir = step >= lastStep.current ? "tn-step-next" : "tn-step-back";
  useEffect(() => {
    lastStep.current = step;
  }, [step]);
  const [d, setD] = useState<Draft>(()=>({...initialDraft(), ...placement}));
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const set = useCallback((p: Partial<Draft>) => setD((prev) => ({ ...prev, ...p })), []);

  const afterWipe = useCallback(() => {
    let exists = false;
    try {
      exists = !actor && window.localStorage.getItem(LOCAL_STORAGE_KEY) !== null;
    } catch {
      // storage blocked
    }
    setPhase(exists ? { kind: "returning" } : { kind: "form" });
  }, [actor]);

  // Move focus to the step title so screen readers announce the new step.
  const firstStep = useRef(true);
  useEffect(() => {
    if (phase.kind !== "form") return;
    if (firstStep.current) {
      firstStep.current = false; // the name field takes focus on arrival
      return;
    }
    headingRef.current?.focus();
  }, [step, phase.kind]);

  const errors = tried ? stepErrors(step, d, todayIn(d.timeZone)) : {};
  const next = () => {
    const errs = stepErrors(step, d, todayIn(d.timeZone));
    setError(null);
    if (Object.keys(errs).length) {
      setTried(true);
      // Move focus to the first field that needs fixing, so keyboard and screen reader users land on it.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setTried(false);
    setStep(Math.min(STEPS.length - 1, step + 1));
  };

  const create = async () => {
    if (saving) return;
    const today = todayIn(d.timeZone);
    for (let i = 0; i < STEPS.length - 1; i++) {
      if (summary(stepErrors(i, d, today))) {
        setStep(i);
        setTried(true);
        return;
      }
    }
    setSaving(true);
    setError(null);
    const answers: OnboardingAnswers = {
      ...d,
      exams: d.exams.filter((e) => e.title.trim()),
      commitments: d.commitments.map((c) => ({ ...c, label: c.label.trim() || c.kind })),
    };
    const now = new Date();
    if (actor) {
      const result = await requestLive<WorkspaceSnapshot>(actor,"join",[answers,invitation]);
      setSaving(false);
      if (!result.ok) return setError(result.error.message);
      setPhase({kind:"intro",ws:result.value,adapter:createLiveAdapter(actor)});
      return;
    }
    const storage = getBrowserStorage();
    const unavailable = "Browser storage is unavailable. Allow storage or free up space to create your workspace, or try the demo.";
    if (!storage) {
      setSaving(false);
      setError(unavailable);
      return;
    }
    const adapter = createDemoAdapter({ storage, storageKey: LOCAL_STORAGE_KEY, mode: "local", seed: () => createLocalWorkspace(answers, now) });
    const res = await adapter.reset();
    setSaving(false);
    if (!res.ok) {
      setError(`Your workspace could not be saved: ${res.error.message}`);
      return;
    }
    const saved = await adapter.load();
    if (!saved.ok || saved.value.persistence !== "local") {
      setError(unavailable);
      return;
    }
    setPhase({ kind: "intro", ws: res.value, adapter });
  };

  if (phase.kind === "wipe") return <PixelTransition onDone={afterWipe} />;

  return (
    <div className="tn-paper flex min-h-dvh flex-col bg-[#fafafa] text-[#101010]" style={{ colorScheme: "light" }}>
      <header className="flex items-center justify-between px-5 py-4 sm:px-10">
        <Link href="/" className="rounded-sm"><Wordmark className="text-sm" /><span className="sr-only"> home</span></Link>
        {phase.kind === "form" ? <Link href="/demo" className="text-sm underline underline-offset-4">Try the demo instead</Link> : null}
      </header>

      {phase.kind === "returning" ? (
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 pb-24">
          <h1 className="text-3xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-3 text-[#4a4d52]">This browser already has your workspace.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/app" className="inline-flex min-h-12 items-center rounded-xl bg-[#101010] px-6 text-sm font-medium text-white">Open your workspace</Link>
            <button type="button" onClick={() => setPhase({ kind: "form" })} className="inline-flex min-h-12 items-center rounded-xl border border-[#101010] px-6 text-sm font-medium">
              Set up a new one
            </button>
          </div>
          <p className="mt-3 text-xs text-[#6b6f76]">Setting up a new one replaces the workspace saved in this browser when you finish.</p>
        </main>
      ) : phase.kind === "intro" ? (
        <BopsIntro ws={phase.ws} adapter={phase.adapter} />
      ) : (
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 pb-10 pt-2 sm:px-6 sm:pt-6">
          <div className="rounded-[28px] border border-[#101010] bg-white/90 px-5 pb-0 pt-6 shadow-[4px_4px_0_#101010] sm:px-9 sm:pt-9">
          <ol className="mb-8 flex gap-1.5" aria-label="Progress">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex-1">
                <span className={`block h-1 rounded-full ${i <= step ? "bg-[#101010]" : "bg-[#d9dbde]"}`} />
                <span className="sr-only">{s.title}{i === step ? " (current)" : i < step ? " (done)" : ""}</span>
              </li>
            ))}
          </ol>
          <p className="font-mono text-xs text-[#6b6f76]">Step {step + 1} of {STEPS.length}</p>
          <div key={`h${step}`} className={`flex flex-col ${stepDir}`}>
            <h1 ref={headingRef} tabIndex={-1} className="relative mt-1 inline-block self-start text-[clamp(1.75rem,4vw,2.5rem)] font-semibold tracking-tight focus:outline-none focus-visible:outline-none">
              <AnimatedText text={STEPS[step]!.title} step={14} />
              <SketchUnderline key={step} className="tn-sketch-late absolute -bottom-2 left-0 h-3 w-full text-[#a7adb8]" />
            </h1>
            <p className="mt-4 text-[#4a4d52]">{STEPS[step]!.hint}</p>
          </div>

          <form
            className="mt-8"
            onSubmit={(e) => {
              e.preventDefault();
              if (step < STEPS.length - 1) next();
              else void create();
            }}
          >
            <div key={`s${step}`} className={stepDir}>
              {step === 0 ? <StepAbout assigned={!!placement} d={d} set={set} errors={errors} /> : step === 1 ? <StepSubjects d={d} set={set} errors={errors} /> : step === 2 ? <StepSkills d={d} set={set} errors={errors} /> : step === 3 ? <StepTime d={d} set={set} errors={errors} /> : <StepReview d={d} />}
            </div>

            {error || summary(errors) ? <p role="alert" className="tn-fade-up mt-6 rounded-xl border border-dashed border-[#b3261e] bg-white px-3 py-2 text-sm text-[#b3261e]">{error ?? summary(errors)}</p> : null}

            <div className="sticky bottom-0 -mx-5 mt-10 flex items-center justify-between gap-3 rounded-b-[27px] border-t border-dashed border-[#cfd2d6] bg-white/95 px-5 py-4 backdrop-blur-sm sm:-mx-9 sm:px-9">
              <button type="button" onClick={() => (setError(null), setTried(false), setStep((s) => Math.max(0, s - 1)))} disabled={step === 0} className="min-h-12 rounded-full px-5 text-sm font-medium transition-colors hover:bg-[#f0f0f0] active:scale-95 disabled:invisible">
                Back
              </button>
              <div className="flex items-center gap-3">
                {step === 2 ? (
                  <button type="button" onClick={() => (setError(null), setTried(false), setStep(3))} className="min-h-12 px-3 text-sm text-[#4a4d52] underline underline-offset-4">Skip</button>
                ) : null}
                <button type="submit" disabled={saving} className="inline-flex min-h-12 items-center rounded-full bg-[#101010] px-7 text-sm font-medium text-white transition-transform active:scale-95 disabled:opacity-60">
                  {step < STEPS.length - 1 ? "Continue" : saving ? "Creating…" : "Create my workspace"}
                </button>
              </div>
            </div>
          </form>
          </div>
        </main>
      )}
    </div>
  );
}
