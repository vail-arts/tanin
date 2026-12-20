import { AnimatedText, textOf } from "./AnimatedText";

/**
 * Hand-drawn marks (original SVG paths). Used sparingly: one underline per page title, arrows only where they
 * point from a cause to a result, a loose circle to flag a number that needs attention.
 */
export function SketchUnderline({ className = "", draw = true }: { className?: string; draw?: boolean }) {
  return (
    <svg viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true" className={`tn-sketch ${draw ? "tn-sketch-draw" : ""} ${className}`} style={{ ["--len" as string]: 220 }}>
      <path d="M2 8.5c22-3.2 46-4.6 70-4.3 25 .3 41 2.6 63 2.2 20-.4 38-2.4 63-3.9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SketchArrow({ className = "", direction = "right" }: { className?: string; direction?: "right" | "down" }) {
  return (
    <svg viewBox="0 0 64 24" aria-hidden="true" className={`tn-sketch tn-sketch-draw ${direction === "down" ? "rotate-90" : ""} ${className}`} style={{ ["--len" as string]: 90 }}>
      <path d="M3 14c10-5.5 22-7.7 35-6.1 6.5.8 12 2.6 19 5.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M49.5 6.8c3 2.3 5.4 4.2 8 6.6-3.4 1-6.4 2.5-9.6 4.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SketchCircle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" preserveAspectRatio="none" aria-hidden="true" className={`tn-sketch tn-sketch-draw pointer-events-none absolute ${className}`} style={{ ["--len" as string]: 340 }}>
      <path d="M64 6c-26-1.5-55 6-58 22 -2.6 14 22 26 55 26 30 0 55-8 54-24C114 15 92 6.5 58 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Page title with the one hand-drawn underline. Plain-text titles settle in letter by letter, then the line draws. */
export function SketchTitle({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const text = textOf(children);
  return (
    <span className={`relative inline-block ${className}`}>
      {text ? <AnimatedText key={text} text={text} /> : children}
      <SketchUnderline className="tn-sketch-late absolute -bottom-2 left-0 h-2.5 w-full text-silver" />
    </span>
  );
}
