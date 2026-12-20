"use client";

/**
 * BOPS avatar. Renders the original BOPS pixel character from the team's TAIVYN project (./sprite.ts, provenance in
 * docs/DEV_LOG.md) on a 44 × 44 canvas scaled with nearest-neighbour sampling. TANIN adds colour tones, hat, glasses
 * and headphones layers, and maps its companion states onto BOPS's own moods and reactions.
 */
import { memo, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import type { BopsSettings } from "@/core/domain/types";
import { BopsSprite, G } from "./sprite";

export type AvatarMood = "idle" | "listening" | "processing" | "responding" | "concern" | "celebrate";
export type { BopsSprite };

/** Whole multiples of the 44-pixel grid keep BOPS crisp. */
export const AVATAR_SIZE: Record<BopsSettings["size"], number> = { small: G * 1.5, medium: G * 2, large: G * 3 };

const MOOD = { idle: "idle", listening: "listening", processing: "thinking", responding: "talking", concern: "surprised", celebrate: "happy" } as const;

type Props = {
  settings: Pick<BopsSettings, "color" | "accessory" | "motion"> & { variant?: "boy" | "girl" };
  mood?: AvatarMood;
  size: number;
  /** false: a still portrait (minimised pill, small previews). */
  animate?: boolean;
  /** Eyes follow the pointer across the page, as in TAIVYN. */
  followPointer?: boolean;
  className?: string;
};

export const BopsAvatar = memo(forwardRef<BopsSprite | null, Props>(function BopsAvatar({ settings, mood = "idle", size, animate = true, followPointer = false, className = "" }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spriteRef = useRef<BopsSprite | null>(null);
  // The sprite must exist before the ref is handed to the parent. Layout effects and the imperative handle run in
  // declaration order in the same commit, so create it here first (an effect would run after the handle, leaving
  // the parent with null forever).
  useLayoutEffect(() => {
    const sprite = new BopsSprite(canvasRef.current!, settings.variant ?? "boy");
    spriteRef.current = sprite;
    return () => {
      sprite.destroy();
      spriteRef.current = null;
    };
    // The sprite lives for the component's lifetime; settings are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useImperativeHandle(ref, () => spriteRef.current as BopsSprite, []);

  useLayoutEffect(() => {
    const s = spriteRef.current;
    if (!s) return;
    s.setLook(settings.color, settings.accessory);
    s.setVariant(settings.variant ?? "boy");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    s.calm = !animate || reduce || settings.motion !== "full";
    s.fps = settings.motion === "static" ? 8 : 30;
    s.setPortrait(!animate);
    if (!animate) {
      const theme = new MutationObserver(() => s.setPortrait(true));
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => theme.disconnect();
    }
  }, [settings.color, settings.accessory, settings.variant, settings.motion, animate]);

  useEffect(() => {
    const s = spriteRef.current;
    if (!s) return;
    s.setMood(MOOD[mood]);
    if (mood === "celebrate") s.react("celebrate");
    if (mood === "concern") s.react("shake");
    if (mood === "listening") s.react("perk");
  }, [mood]);

  useEffect(() => {
    if (!followPointer || !animate) return;
    let last = 0;
    const onMove = (e: PointerEvent) => {
      if (e.timeStamp - last < 80) return; // a dozen updates a second is plenty
      last = e.timeStamp;
      spriteRef.current?.lookAt(e.clientX, e.clientY);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [followPointer, animate]);

  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <canvas ref={canvasRef} width={G} height={G} className="block size-full" style={{ imageRendering: "pixelated" }} />
      {mood === "processing" ? (
        <span className="absolute -top-1 left-1/2 flex -translate-x-1/2 gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="size-1.5 rounded-full bg-ink" style={animate && settings.motion === "full" ? { animation: `tn-dot 1s ${i * 0.15}s ease-in-out infinite` } : undefined} />
          ))}
        </span>
      ) : null}
    </span>
  );
}));
