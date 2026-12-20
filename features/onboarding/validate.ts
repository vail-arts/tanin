import type { Draft } from "./steps";

/**
 * Onboarding validation. Every check reports a problem; none of them rewrites what the student typed.
 * The blocked-word list is deliberately tiny and English-only: it catches obvious insults in a name,
 * it is not a moderation system.
 */
export const todayIn = (tz: string) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const key = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const BLOCKED = ["idiot", "stupid", "dumb", "fuck", "shit", "bitch", "bastard", "asshole", "nazi"];
const LETTER = /\p{L}/u;
const NAME_OK = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;

const rude = (s: string) => {
  const words = s.toLowerCase().split(/[^\p{L}]+/u);
  return words.some((w) => BLOCKED.includes(w));
};

export function checkName(raw: string): string | null {
  const s = raw.trim();
  if (!s) return "Add your name to continue.";
  if ((s.match(/\p{L}/gu)?.length ?? 0) < 2) return "Use at least 2 letters.";
  if (s.length > 40) return "Keep your name under 40 characters.";
  if (!NAME_OK.test(s)) return "Use letters, spaces, apostrophes or hyphens only.";
  if (rude(s)) return "Please use a different name.";
  return null;
}

export function checkEntry(raw: string, existing: readonly string[], what: string, max = 40): string | null {
  const s = raw.trim();
  if (!s) return `Type a ${what} first.`;
  if (s.length > max) return `Keep it under ${max} characters.`;
  if (!LETTER.test(s)) return "Use at least one letter.";
  if (rude(s)) return "Please use different wording.";
  if (existing.some((e) => key(e) === key(s))) return `That ${what} is already on your list.`;
  return null;
}

export function checkSection(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} -]{0,5}$/u.test(s)) return "Use a short section like A or B-2.";
  return null;
}

/** `today` is YYYY-MM-DD in the student's time zone. */
export function checkExamDate(date: string | undefined, today: string): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const d = m ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)) : null;
  if (!m || !d || d.getUTCMonth() !== +m[2]! - 1 || d.getUTCDate() !== +m[3]!) return "Pick a real date.";
  if (date < today) return "That date is in the past.";
  const limit = `${+today.slice(0, 4) + 2}${today.slice(4)}`;
  if (date > limit) return "Pick a date within the next two years.";
  return null;
}

const blockError = (b: { weekdays: readonly number[]; start: string; end: string }): string | null => {
  if (!b.start || !b.end) return "Add both a start and an end time.";
  if (![b.start, b.end].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return "Use a valid time.";
  if (b.end <= b.start) return "The end time must be after the start time.";
  if (b.weekdays.length === 0) return "Pick at least one day.";
  return null;
};

/** Field errors for one step, keyed by field. An empty object means the step can continue. */
export function stepErrors(step: number, d: Draft, today: string): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (k: string, v: string | null) => {
    if (v) out[k] = v;
  };
  if (step === 0) {
    put("name", checkName(d.displayName));
    put("section", checkSection(d.section ?? ""));
    if ((d.stream ?? "").trim().length > 40) out.stream = "Keep it under 40 characters.";
  }
  if (step === 1 && d.subjects.length === 0) out.subjects = "Pick at least one subject.";
  if (step === 1 && d.subjects.length > 20) out.subjects = "Keep up to 20 subjects.";
  if (step === 2 && (d.skills.length > 40 || d.interests.length > 20)) out.skills = "Keep up to 40 skills and 20 interests.";
  if (step === 2 && (d.goals ?? "").length > 500) out.goals = "Keep your goal under 500 characters.";
  if (step === 3) {
    const busy = new Set<string>();
    d.commitments.forEach((c, i) => {
      const id = JSON.stringify([c.kind, key(c.label), c.start, c.end, [...c.weekdays].sort()]);
      put(`commit-${i}`, blockError(c) ?? (busy.has(id) ? "This commitment is already listed." : null));
      busy.add(id);
    });
    const seen = new Set<string>();
    d.freeTime.forEach((b, i) => {
      const id = [b.start, b.end, ...[...b.weekdays].sort()].join("|");
      put(`free-${i}`, blockError(b) ?? (seen.has(id) ? "This free time is already listed." : null));
      seen.add(id);
    });
    if (d.freeTime.length === 0 && !d.freeTimeLater) out.free = "Add when you can work on projects, or tick “I'll add this later”.";
    d.exams.forEach((e, i) => {
      const title = e.title.trim();
      if (!title) put(`exam-${i}`, "Name the exam, or remove this row.");
      else if (title.length > 80) put(`exam-${i}`, "Keep the exam name under 80 characters.");
      else if (!d.subjects.includes(e.subject)) put(`exam-${i}`, "Choose a current subject for this exam.");
      else if (d.exams.slice(0, i).some(x => x.subject === e.subject && x.date === e.date && key(x.title) === key(title))) put(`exam-${i}`, "This exam is already listed.");
      else put(`exam-${i}`, checkExamDate(e.date, today));
    });
  }
  return out;
}

/** The first message, for the summary alert under the form. */
export function summary(errors: Record<string, string>): string | null {
  const keys = Object.keys(errors);
  if (!keys.length) return null;
  const first = errors[keys[0]!]!;
  return keys.length === 1 ? first : `${first} (${keys.length} things to fix)`;
}
