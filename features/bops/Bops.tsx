"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { COMMAND_REGISTRY, handleCommand, MUTATING_ACTIONS, type CommandIntent } from "@/core/commands";
import { getZonedParts } from "@/core/domain/time";
import type { BopsSettings, CommandAction, CommandResult, Notification, WorkspaceSnapshot } from "@/core/domain/types";
import { isSafeExternalUrl, isSafeInternalPath, resolveDeepLink } from "@/core/routes";
import { formatDuration, remainingMs, elapsedMs } from "@/core/timers";
import type { WorkspaceAdapter } from "@/data/adapter";
import { Icon } from "@/features/workspace/Icon";
import { runCommandAction } from "@/features/workspace/runAction";
import { useMode } from "@/features/workspace/WorkspaceProvider";
import { AVATAR_SIZE, BopsAvatar, type AvatarMood, type BopsSprite } from "./Avatar";
import { bopsReducer, initialBopsState, inQuietHours } from "./machine";
import { useHoldToTalk, type SpeechError } from "./speech";
import type { BopsEventPriority } from "./types";

const QUICK: { label: string; intent: CommandIntent; params?: Record<string, number> }[] = [
  { label: "Today", intent: "SHOW_TODAY" },
  { label: "Next deadline", intent: "DEADLINE" },
  { label: "Am I overloaded?", intent: "SHOW_WORKLOAD" },
  { label: "25 min timer", intent: "START_TIMER", params: { minutes: 25 } },
];

const PRIORITY: Partial<Record<Notification["eventType"], BopsEventPriority>> = {
  overload_detected: "error_or_response",
  invitation_received: "reminder",
  message_received: "reminder",
  reminder_due: "reminder",
  timer_finished: "reminder",
  exam_upcoming: "reminder",
  task_due: "reminder",
  announcement_changed: "reminder",
  plan_applied: "celebration",
  invitation_accepted: "celebration",
  task_completed: "celebration",
};

const HOLD_MS = 280;
const MARGIN = 12;

function useViewport() {
  const [vp, setVp] = useState({ w: 1280, h: 800, mobile: false });
  useEffect(() => {
    const read = () => setVp({ w: window.innerWidth, h: window.innerHeight, mobile: window.innerWidth < 768 });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return vp;
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(mq.matches);
    const on = () => setR(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return r;
}

/** The free area BOPS may sit in: inside the sidebar, top bar and phone tab bar, never over them. */
function useSafeArea(vpW: number, vpH: number) {
  const [area, setArea] = useState({ left: MARGIN, top: MARGIN, right: vpW - MARGIN, bottom: vpH - MARGIN });
  useEffect(() => {
    const read = () => {
      const box = (k: string) => {
        const r = document.querySelector(`[data-bops-avoid="${k}"]`)?.getBoundingClientRect();
        return r && r.width > 0 && r.height > 0 ? r : null;
      };
      const l = box("left");
      const t = box("top");
      const b = box("bottom");
      setArea({ left: (l ? l.right : 0) + MARGIN, top: (t ? t.bottom : 0) + MARGIN, right: window.innerWidth - MARGIN, bottom: (b ? b.top : window.innerHeight) - MARGIN });
    };
    read();
    const ro = new ResizeObserver(read);
    document.querySelectorAll("[data-bops-avoid]").forEach((e) => ro.observe(e));
    window.addEventListener("resize", read);
    return () => (ro.disconnect(), window.removeEventListener("resize", read));
  }, [vpW, vpH]);
  return area;
}

/** Animates its own height whenever its content changes size, so the bubble grows and shrinks instead of jumping. */
function AutoHeight({ children, reduce }: { children: React.ReactNode; reduce: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const last = useRef<number | null>(null);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    let animation: Animation | undefined;
    const ro = new ResizeObserver(() => {
      const h = i.offsetHeight;
      const prev = last.current;
      last.current = h;
      if (prev === null || reduce || Math.abs(prev - h) < 2) return;
      animation?.cancel();
      animation = o.animate([{ height: `${prev}px` }, { height: `${h}px` }], { duration: 300, easing: "cubic-bezier(.25,1.1,.4,1)" });
    });
    ro.observe(i);
    return () => { ro.disconnect(); animation?.cancel(); };
  }, [reduce]);
  return (
    <div ref={outer} className="overflow-hidden">
      <div ref={inner}>{children}</div>
    </div>
  );
}

/** Answer text arrives word by word (a light fade, not a cover block). */
function RevealWords({ text, animate }: { text: string; animate: boolean }) {
  if (!animate) return <>{text}</>;
  const words = text.split(/(\s+)/);
  let n = 0;
  return (
    <>
      {words.map((w, i) => (/^\s+$/.test(w) ? w : <span key={i} className="tn-word" style={{ animationDelay: `${Math.min(n++, 40) * 16}ms` }}>{w}</span>))}
    </>
  );
}

export function Bops({ ws, adapter }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter }) {
  const settings = ws.bopsSettings;
  const mode = useMode();
  const router = useRouter();
  const pathname = usePathname();
  const vp = useViewport();
  const reduced = useReducedMotion();
  const [state, dispatch] = useReducer(bopsReducer, initialBopsState);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<CommandResult | null>(null);
  const [revealKey, setRevealKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const dragFrame = useRef(0);
  const latestDrag = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [tick, setTick] = useState(() => Date.now());
  const holdTimer = useRef<number | null>(null);
  const press = useRef<{ pointer: number; x: number; y: number; ox: number; oy: number; moved: boolean; holding: boolean } | null>(null);
  const knownNotes = useRef<Set<string> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sprite = useRef<BopsSprite | null>(null);
  const lastMove = useRef<{ x: number; t: number } | null>(null);
  const size = AVATAR_SIZE[settings.size];
  const motion = reduced ? "reduced" : settings.motion;
  const effective = useMemo(() => ({ ...settings, motion }), [settings, motion]);
  const motionRef = useRef(motion);
  motionRef.current = motion;

  // ---- position: one of four safe corners (inside the sidebar, top bar and phone tab bar) ----
  const safe = useSafeArea(vp.w, vp.h);
  const minX = safe.left;
  const minY = safe.top;
  const maxX = Math.max(minX, safe.right - size);
  const maxY = Math.max(minY, safe.bottom - size);
  const corner = { x: Math.round(settings.position.x), y: Math.round(settings.position.y) };
  const pos = drag ?? { x: corner.x ? maxX : minX, y: corner.y ? maxY : minY };
  const saveSettings = useCallback((patch: Partial<BopsSettings>) => void adapter.updateSettings({ bopsSettings: { ...ws.bopsSettings, ...patch } }), [adapter, ws.bopsSettings]);
  /** Released: snap to the nearest corner (the move animates on a spring). */
  const snapTo = (x: number, y: number) => saveSettings({ position: { x: x + size / 2 > (minX + maxX + size) / 2 ? 1 : 0, y: y + size / 2 > (minY + maxY + size) / 2 ? 1 : 0 } });
  const [pressing, setPressing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [tucked, setTucked] = useState(false);

  // ---- running timer chip ----
  const timer = ws.timers.find((t) => t.ownerId === ws.currentUserId && t.state === "running");
  useEffect(() => {
    if (!timer && !settings.quietHours) return;
    const id = window.setInterval(() => setTick(Date.now()), timer ? 1000 : 30000);
    return () => window.clearInterval(id);
  }, [timer?.id, settings.quietHours]);

  // Only the latest command may reveal a reply or trigger its delayed action.
  const sequence = useRef(0);
  const cancelWait = useRef<(() => void) | null>(null);
  const talkTimer = useRef<number | undefined>(undefined);
  const focusFrame = useRef(0);
  const resetReply = useCallback(() => {
    sequence.current++;
    cancelWait.current?.();
    cancelWait.current = null;
    window.clearTimeout(talkTimer.current);
    sprite.current?.talk(false);
    cancelAnimationFrame(focusFrame.current);
  }, []);
  useEffect(() => () => {
    resetReply();
    cancelAnimationFrame(dragFrame.current);
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
  }, [resetReply]);

  // ---- commands ----
  const ctx = useMemo(() => ({ mode, actingUserId: ws.currentUserId, workspace: ws }), [mode, ws]);
  const run = useCallback(
    async (input: string | { intent: CommandIntent; params?: Record<string, string | number | boolean> }) => {
      resetReply();
      const token = sequence.current;
      setClosing(false);
      if (typeof input === "string") dispatch({ type: "SUBMIT", text: input });
      else dispatch({ type: "SUBMIT", text: input.intent });
      setOpen(true);
      // Answers are computed locally and instantly; a short beat lets the thinking pose and dots read as a response
      // to the question instead of a flicker. Skipped when motion is reduced.
      if (motionRef.current === "full") await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 190);
        cancelWait.current = () => { window.clearTimeout(timer); resolve(); };
      });
      if (sequence.current !== token) return;
      cancelWait.current = null;
      const res = handleCommand(input, { ...ctx, now: new Date().toISOString() });
      const data = res.data as { autoRun?: boolean; autoRoute?: string } | undefined;
      let shown = res;
      if (data?.autoRun && res.actions[0]?.actionId) {
        const r = await runCommandAction(adapter, ws, { actionId: res.actions[0].actionId, payload: res.actions[0].payload as Record<string, unknown> });
        shown = r.ok ? { ...res, actions: [] } : { kind: "error", message: r.error.message, actions: [] };
      }
      if (sequence.current !== token) return;
      if (data?.autoRoute && isSafeInternalPath(data.autoRoute)) router.push(data.autoRoute);
      setResult(shown);
      setRevealKey((k) => k + 1);
      dispatch({ type: "RESULT_READY" });
      const sp = sprite.current;
      if (sp && motionRef.current === "full") {
        sp.talk(true);
        talkTimer.current = window.setTimeout(() => { sp.talk(false); dispatch({ type: "REPLY_FINISHED" }); }, Math.min(2600, 400 + shown.message.length * 28));
        if (shown.kind === "success") sp.react("nod");
      } else dispatch({ type: "REPLY_FINISHED" });
    },
    [ctx, adapter, ws, router, resetReply],
  );

  const onAction = async (a: CommandAction) => {
    if (a.route) {
      if (isSafeInternalPath(a.route)) router.push(a.route);
      return;
    }
    const payload = (a.payload ?? {}) as Record<string, unknown>;
    if (a.actionId === "run_command") {
      const { intent, ...params } = payload as { intent: CommandIntent } & Record<string, string | number | boolean>;
      return run({ intent, params });
    }
    if (a.actionId === "open_external") {
      const url = String(payload.url ?? "");
      if (isSafeExternalUrl(url)) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (a.actionId && (MUTATING_ACTIONS as readonly string[]).includes(a.actionId)) {
      setBusy(true);
      const r = await runCommandAction(adapter, ws, { actionId: a.actionId, payload });
      setBusy(false);
      setResult(r.ok ? { kind: "success", message: a.actionId === "add_personal_task" ? "Added to your planner." : a.actionId === "create_reminder" ? "Reminder set. It will show here and in notifications." : "Done.", actions: [] } : { kind: "error", message: r.error.message, actions: [] });
      setRevealKey((k) => k + 1);
    }
  };

  // ---- voice ----
  const onSpeechError = useCallback((e: SpeechError) => {
    if (e === "denied" || e === "unsupported") dispatch({ type: "PERMISSION_DENIED" });
    else dispatch({ type: "HOLD_CANCEL" });
    setOpen(true);
    setResult({
      kind: "error",
      message: e === "unsupported" ? "Voice isn't available in this browser. Type a command instead." : e === "denied" ? "Microphone permission was not given. You can type a command instead." : e === "no-speech" ? "I didn't catch anything. Hold me and speak, or type below." : "Voice input stopped working. Type a command instead.",
      actions: [],
    });
    setRevealKey((k) => k + 1);
  }, []);
  const speech = useHoldToTalk(
    useCallback((t: string) => {
      dispatch({ type: "HOLD_END", transcript: t });
      void run(t);
    }, [run]),
    onSpeechError,
  );

  const beginHold = () => {
    if (!settings.voiceEnabled) {
      setOpen(true);
      setResult({ kind: "info", message: "Voice is off. Turn it on to talk to me by holding, or type below.", actions: [{ label: "Turn voice on", actionId: "bops_voice_on" }] });
      setRevealKey((k) => k + 1);
      return;
    }
    dispatch({ type: "DISMISS" });
    dispatch({ type: "HOLD_START" });
    setClosing(false);
    setOpen(true);
    resetReply();
    speech.start();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || press.current || !e.isPrimary) return;
    press.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, ox: pos.x, oy: pos.y, moved: false, holding: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (settings.voiceEnabled) setPressing(true);
    sprite.current?.hold(1.1, 0.9);
    holdTimer.current = window.setTimeout(() => {
      if (press.current && !press.current.moved) {
        press.current.holding = true;
        beginHold();
      }
    }, HOLD_MS);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || e.pointerId !== p.pointer) return;
    if (p.holding) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > size) endPress(true);
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) > 6) {
      p.moved = true;
      setPressing(false);
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
      // As in TAIVYN, BOPS grows wings while it is carried.
      if (motion === "full") {
        sprite.current?.release();
        sprite.current?.setForm("bird");
        sprite.current?.setFlap(18);
      }
    }
    if (p.moved) {
      const now = e.timeStamp;
      const last = lastMove.current;
      if (last && motion === "full" && now > last.t) sprite.current?.setTilt(Math.max(-0.35, Math.min(0.35, ((e.clientX - last.x) / (now - last.t)) * 0.12)));
      lastMove.current = { x: e.clientX, t: now };
      latestDrag.current = { x: Math.min(maxX, Math.max(minX, p.ox + dx)), y: Math.min(maxY, Math.max(minY, p.oy + dy)) };
      if (!dragFrame.current) dragFrame.current = requestAnimationFrame(() => {
        dragFrame.current = 0;
        setDrag(latestDrag.current);
      });
    }
  };
  const endPress = (cancelled: boolean) => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    setPressing(false);
    const p = press.current;
    press.current = null;
    lastMove.current = null;
    if (!p) return;
    const sp = sprite.current;
    if (sp) {
      sp.release();
      if (p.moved) {
        // Land: fold the wings, level out and settle with a squash.
        sp.setFlap(0);
        sp.setTilt(0);
        sp.setForm("blob");
        sp.squash(0.25);
      }
    }
    if (p.holding) {
      if (cancelled) {
        speech.cancel();
        dispatch({ type: "HOLD_CANCEL" });
      } else if (settings.voiceEnabled) speech.stop();
      return;
    }
    if (p.moved) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = 0;
      const last = latestDrag.current;
      latestDrag.current = null;
      if (last && !cancelled) snapTo(last.x, last.y);
      setDrag(null);
      return;
    }
    if (!cancelled) {
      if (motion === "full") sp?.react("boop");
      toggle();
    }
  };

  // ---- react to real app events (new notifications for this user) ----
  const quiet = useMemo(() => {
    const p = getZonedParts(tick, ws.timeZone);
    return inQuietHours(settings.quietHours, p.hour * 60 + p.minute);
  }, [tick, ws.timeZone, settings.quietHours]);
  useEffect(() => {
    const mine = ws.notifications.filter((n) => n.recipientId === ws.currentUserId);
    if (knownNotes.current === null) {
      knownNotes.current = new Set(mine.map((n) => n.id));
      return;
    }
    for (const n of mine) {
      if (knownNotes.current.has(n.id)) continue;
      knownNotes.current.add(n.id);
      if (!n.readAt) dispatch({ type: "NOTIFY", eventKey: n.id, priority: PRIORITY[n.eventType] ?? "reminder" });
    }
  }, [ws.notifications, ws.currentUserId]);
  useEffect(() => {
    if (!quiet && state.queue.length && state.overlay !== "notification" && state.primary === "idle") dispatch({ type: "NEXT_NOTIFICATION" });
  }, [quiet, state.queue.length, state.overlay, state.primary]);
  const notice = state.overlay === "notification" && state.current ? ws.notifications.find((n) => n.id === state.current!.eventKey) : undefined;

  // Escape closes the bubble
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (close(), dispatch({ type: "DISMISS" }));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Close on navigation so the bubble never covers the new page's content.
  useEffect(() => {
    setOpen(false);
    setClosing(false);
    resetReply();
    speech.cancel();
    dispatch({ type: "DISMISS" });
  }, [pathname, resetReply, speech.cancel, settings.hidden, settings.minimized]);

  // Out of the way while the page scrolls or a widget is being dragged; back when things settle.
  useEffect(() => {
    let t: number | undefined;
    const onScroll = () => {
      setTucked(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setTucked(document.documentElement.classList.contains("tn-dragging")), 900);
    };
    const mo = new MutationObserver(() => {
      if (document.documentElement.classList.contains("tn-dragging")) setTucked(true);
      else onScroll();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => (window.clearTimeout(t), mo.disconnect(), window.removeEventListener("scroll", onScroll, { capture: true }));
  }, []);

  const mood: AvatarMood =
    state.primary === "listening" ? "listening" : state.primary === "processing" ? "processing" : notice?.eventType === "overload_detected" || result?.kind === "error" ? "concern" : notice && PRIORITY[notice.eventType] === "celebration" ? "celebrate" : state.primary === "responding" && open ? "responding" : "idle";
  const phase = state.primary === "listening" ? "listening" : state.primary === "processing" ? "thinking" : result ? "answer" : "ready";

  function toggle() {
    if (open && !closing) close();
    else {
      setClosing(false);
      setOpen(true);
      focusFrame.current = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }
  }
  function close() {
    if (!open) return;
    resetReply();
    speech.cancel();
    dispatch({ type: "DISMISS" });
    if (motionRef.current === "reduced") return setOpen(false);
    setClosing(true);
  }

  if (settings.hidden) return null;
  if (settings.minimized) {
    return (
      <button
        type="button"
        onClick={() => saveSettings({ minimized: false })}
        className="tn-pop fixed z-40 inline-flex min-h-10 items-center gap-2 rounded-full border border-ink bg-surface px-3 text-sm font-medium shadow-hard"
        style={{ right: vp.w - safe.right, bottom: vp.h - safe.bottom }}
      >
        <BopsAvatar settings={effective} size={22} animate={false} /> Show BOPS
      </button>
    );
  }

  // The bubble opens out of BOPS: anchored to the side BOPS sits on, growing from BOPS's centre.
  const cardWidth = Math.min(360, safe.right - safe.left);
  const right = pos.x + size / 2 > (minX + maxX + size) / 2;
  const below = pos.y + size / 2 <= (minY + maxY + size) / 2;
  const cardLeft = Math.min(Math.max(safe.left, right ? pos.x + size - cardWidth : pos.x), vp.w - cardWidth - MARGIN);
  const originX = pos.x + size / 2 - cardLeft;
  const cardStyle: React.CSSProperties & Record<string, string | number> = below
    ? { left: cardLeft, top: pos.y + size + 10, width: cardWidth, maxHeight: Math.max(120, safe.bottom - pos.y - size - 10), "--ox": `${originX}px`, "--oy": "-12px" }
    : { left: cardLeft, bottom: vp.h - pos.y + 10, width: cardWidth, maxHeight: Math.max(120, pos.y - safe.top - 10), "--ox": `${originX}px`, "--oy": "calc(100% + 12px)" };
  const tail = <span aria-hidden="true" className={`tn-bubble-tail ${below ? "top" : "bottom"}`} style={{ left: Math.max(18, Math.min(cardWidth - 30, originX - 7)) }} />;
  const tuck = tucked && !open && !drag && !press.current;
  const smooth = motion !== "reduced";

  return (
    <>
      {timer ? (
        <span className="fixed z-40 rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-xs tabular-nums shadow-sm" style={{ left: pos.x + size / 2, top: pos.y - 14, transform: "translateX(-50%)" }} aria-hidden="true">
          {formatDuration(timer.kind === "timer" ? remainingMs(timer, tick) ?? 0 : elapsedMs(timer, tick))}
        </span>
      ) : null}

      <button
        type="button"
        data-testid="bops"
        data-corner={`${corner.y ? "bottom" : "top"}-${corner.x ? "right" : "left"}`}
        className="tn-bops fixed z-40 touch-none select-none rounded-full outline-offset-4"
        style={{
          left: 0,
          top: 0,
          width: size,
          height: size,
          cursor: drag ? "grabbing" : "pointer",
          transition: drag || !smooth ? "none" : undefined,
          transform: `translate3d(${pos.x + (tuck ? (right ? 1 : -1) * size * 0.55 : 0)}px, ${pos.y}px, 0) scale(${tuck ? 0.86 : 1})`,
          opacity: tuck ? 0.55 : 1,
        }}
        aria-label={`BOPS companion. Press to open commands${settings.voiceEnabled ? ", hold to talk" : ""}. Drag to move; it settles in the nearest corner.`}
        aria-expanded={open}
        aria-controls="bops-card"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => e.pointerId === press.current?.pointer && endPress(false)}
        onPointerCancel={(e) => e.pointerId === press.current?.pointer && endPress(true)}
        onLostPointerCapture={(e) => e.pointerId === press.current?.pointer && endPress(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {pressing && smooth ? <span aria-hidden="true" className="tn-hold-ring" /> : null}
        {state.primary === "listening" && smooth ? (
          <>
            <span aria-hidden="true" className="tn-listen-ring" />
            <span aria-hidden="true" className="tn-listen-ring" style={{ animationDelay: "0.6s" }} />
          </>
        ) : null}
        <BopsAvatar ref={sprite} settings={effective} mood={mood} size={size} followPointer={motion === "full"} />
        {state.queue.length + (notice ? 1 : 0) > 0 && !open ? <span className="tn-badge absolute right-0 top-0 size-3 rounded-full border-2 border-surface bg-ink" aria-hidden="true" /> : null}
      </button>
      <span className="sr-only" aria-live="polite">{state.primary === "listening" ? "Listening" : state.primary === "processing" ? "Thinking" : ""}</span>

      {/* Event bubble (not while the main bubble is open) */}
      {notice && !open ? (
        <div role="status" className="tn-bubble fixed z-40 rounded-[20px] border border-ink bg-surface p-3 text-sm shadow-hard" style={{ ...cardStyle, maxHeight: undefined }}>
          {tail}
          <p>{notice.message}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="inline-flex min-h-8 items-center rounded-full border border-ink bg-ink px-3 text-[13px] font-medium text-surface"
              onClick={() => {
                const target = notice.eventType.startsWith("invitation") || notice.eventType === "overload_detected" || notice.eventType === "plan_applied" ? { type: "team" as const, id: notice.entityId } : notice.eventType.startsWith("announcement") ? { type: "announcement" as const, id: notice.entityId } : notice.eventType === "exam_upcoming" ? { type: "exam" as const, id: notice.entityId } : notice.eventType === "message_received" ? { type: "direct" as const, id: notice.entityId } : notice.eventType === "task_comment" || notice.eventType === "task_due" ? { type: "task" as const, id: notice.entityId } : null;
                const link = target ? resolveDeepLink(mode, target, ws) : null;
                void adapter.update("notifications", notice.id, { readAt: new Date().toISOString() });
                dispatch({ type: "DISMISS" });
                router.push(link?.ok ? `${link.href}${notice.eventType === "overload_detected" ? (link.href.includes("?") ? "&" : "?") + "preview=1" : ""}` : `/${mode === "demo" ? "demo" : "app"}/notifications`);
              }}
            >
              {notice.eventType === "overload_detected" ? "Preview a rebalance" : "Open"}
            </button>
            <button type="button" className="inline-flex min-h-8 items-center rounded-full border border-line px-3 text-[13px] hover:border-ink" onClick={() => dispatch({ type: "DISMISS" })}>Later</button>
          </div>
        </div>
      ) : null}

      {open ? (
        <section
          id="bops-card"
          aria-label="BOPS"
          className={`tn-bubble fixed z-40 flex flex-col rounded-[22px] border border-ink bg-surface shadow-hard-lg ${closing ? "tn-bubble-out" : ""}`}
          style={cardStyle}
          onAnimationEnd={(e) => {
            if (closing && e.target === e.currentTarget) {
              setOpen(false);
              setClosing(false);
            }
          }}
        >
          {tail}
          <div className="flex items-center justify-between gap-2 px-3.5 pb-1 pt-2.5">
            <p className="flex items-center gap-2 text-xs font-medium" aria-live="polite">
              <span className={`tn-phase inline-flex h-6 items-center gap-1.5 rounded-full border px-2 ${phase === "listening" ? "border-ink bg-ink text-surface" : "border-line"}`} data-phase={phase}>
                {phase === "listening" ? <><span className="tn-rec size-1.5 rounded-full bg-surface" /> Listening</> : phase === "thinking" ? <>Thinking<span className="tn-dots" aria-hidden="true"><i /><i /><i /></span></> : phase === "answer" ? "BOPS" : "Ready"}
              </span>
            </p>
            <div className="flex items-center">
              <button type="button" className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:text-ink" aria-label="Minimise BOPS" onClick={() => { setOpen(false); saveSettings({ minimized: true }); }}>
                <Icon name="minus" className="size-4" />
              </button>
              <button type="button" className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:text-ink" aria-label="Close" onClick={() => { close(); dispatch({ type: "DISMISS" }); }}>
                <Icon name="close" className="size-4" />
              </button>
            </div>
          </div>
          <div className="relative min-h-0 flex-1 overflow-y-auto px-3.5 pb-3">
            <AutoHeight reduce={!smooth}>
              {phase === "listening" ? (
                <p className="text-sm">
                  {speech.heard ? <span className="italic">&ldquo;{speech.heard}&rdquo;</span> : <span className="text-muted">Go ahead, I&apos;m listening.</span>}
                  <span className="mt-1 block text-xs text-muted">Let go to send. Slide away to cancel.</span>
                </p>
              ) : phase === "thinking" ? (
                <p className="text-sm text-muted">{state.pendingText ? <>Looking into &ldquo;{state.pendingText.length > 60 ? `${state.pendingText.slice(0, 59)}…` : state.pendingText}&rdquo;</> : "Looking that up"}</p>
              ) : result ? (
                <div key={revealKey} aria-live="polite" data-testid="bops-answer">
                  <p className={`text-[15px] leading-relaxed ${result.kind === "error" ? "text-risk" : ""}`}><RevealWords text={result.message} animate={smooth} /></p>
                  {result.actions.length ? (
                    <div className="tn-fade-up mt-3 flex flex-wrap gap-1.5">
                      {result.actions.map((a, i) => (
                        <button
                          key={i}
                          type="button"
                          disabled={busy}
                          className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-transform active:scale-95 ${i === 0 ? "border-ink bg-ink text-surface" : "border-line hover:border-ink"}`}
                          onClick={() => (a.actionId === "bops_voice_on" ? (saveSettings({ voiceEnabled: true }), setResult({ kind: "success", message: "Voice is on. Hold me and speak, then let go. Your browser may use its own speech service to turn speech into text.", actions: [] })) : void onAction(a))}
                        >
                          {a.label}
                          {a.actionId === "open_external" ? <Icon name="external" className="size-3.5" /> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted">
                  I answer from your own planner, teams and timers. I&apos;m rule-based, so I can&apos;t chat about anything else.
                  {settings.voiceEnabled && speech.supported ? " Hold me to talk." : ""}
                </p>
              )}
            </AutoHeight>
            {result?.actions.length && phase === "answer" ? null : <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK.map((q) => (
                <button key={q.label} type="button" className="inline-flex min-h-8 items-center rounded-full border border-dashed border-line px-3 text-[13px] transition-[border-color,transform] hover:border-ink active:scale-95" onClick={() => void run({ intent: q.intent, params: q.params })}>
                  {q.label}
                </button>
              ))}
            </div>}
          </div>
          <form
            className="flex items-center gap-2 border-t border-dashed border-line p-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              void run(text);
              setText("");
            }}
          >
            <label htmlFor="bops-input" className="sr-only">Type a command</label>
            <input
              ref={inputRef}
              id="bops-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={COMMAND_REGISTRY[Math.floor((tick / 8000) % COMMAND_REGISTRY.length)]!.example}
              className="min-h-10 min-w-0 flex-1 rounded-full border border-line bg-surface px-3.5 text-sm focus-visible:border-ink focus-visible:outline-none"
              maxLength={200}
              autoComplete="off"
            />
            {settings.voiceEnabled && speech.supported && !state.voiceBlocked ? (
              <button
                type="button"
                className={`relative inline-flex size-10 items-center justify-center rounded-full border transition-colors ${speech.listening ? "border-ink bg-ink text-surface" : "border-line hover:border-ink"}`}
                aria-label="Hold to talk"
                aria-pressed={speech.listening}
                onPointerDown={(e) => { if (e.button !== 0 || !e.isPrimary) return; e.preventDefault(); beginHold(); }}
                onPointerUp={() => speech.stop()}
                onPointerLeave={() => { if (state.primary === "listening") { speech.cancel(); dispatch({ type: "HOLD_CANCEL" }); } }}
                onPointerCancel={() => { speech.cancel(); dispatch({ type: "HOLD_CANCEL" }); }}
                onBlur={() => { if (speech.listening) { speech.cancel(); dispatch({ type: "HOLD_CANCEL" }); } }}
                onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); beginHold(); } }}
                onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") speech.stop(); }}
              >
                {speech.listening && smooth ? <span aria-hidden="true" className="tn-listen-ring" /> : null}
                <Icon name="mic" className="size-4" />
              </button>
            ) : null}
            <button type="submit" disabled={!text.trim()} className="inline-flex size-10 items-center justify-center rounded-full border border-ink bg-ink text-surface transition-[opacity,transform] active:scale-95 disabled:opacity-30" aria-label="Send">
              <Icon name="send" className="size-4" />
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
}
