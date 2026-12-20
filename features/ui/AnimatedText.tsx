/**
 * Title type that settles in letter by letter, once, when it mounts. Screen readers get the plain text; the letters
 * are presentation only. Reduced motion shows the text as is (globals.css).
 */
export function AnimatedText({ text, step = 16, delay = 0 }: { text: string; step?: number; delay?: number }) {
  let i = 0;
  const words = text.split(/(\s+)/);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, wi) =>
          /^\s+$/.test(w) ? (
            <span key={wi}>{w}</span>
          ) : (
            <span key={wi} className="inline-block whitespace-nowrap">
              {[...w].map((ch, ci) => (
                <span key={ci} className="tn-type-char" style={{ animationDelay: `${delay + i++ * step}ms` }}>
                  {ch}
                </span>
              ))}
            </span>
          ),
        )}
      </span>
    </>
  );
}

/** Plain text of simple children (strings, numbers and arrays of them); null when anything richer is inside. */
export function textOf(children: React.ReactNode): string | null {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) {
    const parts = children.map(textOf);
    return parts.every((p) => p !== null) ? parts.join("") : null;
  }
  if (children === null || children === undefined || children === false) return "";
  return null;
}
