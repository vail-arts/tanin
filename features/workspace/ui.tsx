/** Shared presentational primitives. Status always pairs colour with an icon and text. */
import Link from "next/link";
import { TaninWordmark } from "@/features/brand/marks";
import { SketchTitle } from "@/features/ui/sketch";
import { Icon, type IconName } from "./Icon";

export function Wordmark({ className = "" }: { className?: string }) {
  // The TANIN wordmark uses the TAIVYN brand letter outlines (features/brand/marks.tsx). It scales with font size.
  return (
    <span className={`inline-flex items-center ${className}`}>
      <TaninWordmark className="h-[0.78em] w-auto" />
    </span>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
          <SketchTitle>{title}</SketchTitle>
        </h1>
        {description ? <p className="mt-3 max-w-[65ch] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  children,
  action,
  className = "",
  headingLevel = 2,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <section className={`rounded-2xl border border-line bg-surface ${className}`}>
      <div className="flex items-center justify-between gap-3 border-b border-dashed border-line px-4 py-3">
        <H className="text-[15px] font-semibold">{title}</H>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

type Tone = "neutral" | "success" | "warning" | "risk";
const TONE_CLASS: Record<Tone, string> = {
  neutral: "text-muted border-line",
  success: "text-success border-success/40",
  warning: "text-warning border-warning/40",
  risk: "text-risk border-risk/40",
};
const TONE_ICON: Record<Tone, IconName> = { neutral: "info", success: "check", warning: "alert", risk: "alert" };

export function Status({ tone, children, icon }: { tone: Tone; children: React.ReactNode; icon?: IconName }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASS[tone]}`}>
      <Icon name={icon ?? TONE_ICON[tone]} className="size-3.5" />
      {children}
    </span>
  );
}

export function Notice({ children, tone = "neutral" }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <div className={`flex gap-2 rounded-xl border bg-surface px-3 py-2.5 text-sm ${TONE_CLASS[tone]}`}>
      <Icon name={TONE_ICON[tone]} className="mt-0.5 size-4 shrink-0" />
      <div className="text-ink">{children}</div>
    </div>
  );
}

export function ButtonLink({ href, children, variant = "secondary" }: { href: string; children: React.ReactNode; variant?: "primary" | "secondary" }) {
  return (
    <Link href={href} className={buttonClass(variant)}>
      {children}
    </Link>
  );
}

export function buttonClass(variant: "primary" | "secondary" | "destructive" | "quiet" = "secondary", size: "md" | "sm" = "md") {
  const base = `inline-flex ${size === "sm" ? "min-h-8 px-2.5 text-[13px]" : "min-h-10 px-4 text-sm"} items-center justify-center gap-2 rounded-xl font-medium transition-[transform,box-shadow,background-color,opacity,border-color] duration-150 active:translate-x-px active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-x-0 disabled:active:translate-y-0`;
  if (variant === "primary") return `${base} border border-ink bg-ink text-surface hover:shadow-hard hover:-translate-x-px hover:-translate-y-px`;
  if (variant === "destructive") return `${base} border border-risk text-risk hover:bg-risk hover:text-surface`;
  if (variant === "quiet") return `${base} border border-transparent text-ink hover:border-line`;
  return `${base} border border-line bg-surface text-ink hover:border-ink`;
}

export function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 py-2 text-sm text-muted">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function SkillTags({ skills }: { skills: readonly { id: string; name: string; level: number }[] }) {
  if (skills.length === 0) return <span className="text-sm text-muted">No skills shared</span>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
      {skills.map((s) => (
        <li key={s.id} className="rounded-full border border-line px-2 py-0.5 text-xs">
          {s.name} <span className="font-mono text-muted" aria-label={`level ${s.level} of 5`}>{s.level}/5</span>
        </li>
      ))}
    </ul>
  );
}

export function Initials({ name, className = "size-8 text-xs" }: { name: string; className?: string }) {
  const initials = name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-canvas font-semibold ${className}`}>
      {initials}
    </span>
  );
}
