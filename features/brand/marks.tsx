/**
 * Brand marks.
 *
 * PROVENANCE: the letter outlines and the TANENT spark are copied from the team's TAIVYN project
 * (TAIVYN-AI/src/Wordmark.tsx and src/BrandMark.tsx, supplied 2026-12-19). TAIVYN's wordmark is drawn as SVG outlines,
 * not set in a font file, so TANIN's wordmark reuses the same T, A, N and I outlines (bold cut) re-spaced to spell
 * TANIN. No glyph was redrawn. Geist remains the interface typeface.
 */

// Bold-cut glyph outlines from the TAIVYN wordmark (viewBox units), each starting at its original x.
const T = "M1 2h128v14H73v51H57V16H1z";
const A = "M114 67l62-65h9l63 65h-21l-47-49-47 49z";
const I = "M256 2h16v65h-16z"; // starts at x 256
const N = "M545 2h9l89 46V2h15v65h-8l-90-46v46h-15z"; // starts at x 545

// T A keep their original pairing (the A tucks under the T bar). The same 8-unit gap TAIVYN uses between A and I
// separates the remaining letters.
const LAYOUT: readonly { d: string; dx: number }[] = [
  { d: T, dx: 0 },
  { d: A, dx: 0 },
  { d: N, dx: 256 - 545 }, // N at 256..369
  { d: I, dx: 377 - 256 }, // I at 377..393
  { d: N, dx: 401 - 545 }, // N at 401..514
];

export function TaninWordmark({ className = "", title = "TANIN" }: { className?: string; title?: string }) {
  return (
    <svg role="img" aria-label={title} viewBox="0 0 516 70" fill="currentColor" className={className} data-wordmark="taivyn-outlines">
      {LAYOUT.map((g, i) => (
        <path key={i} d={g.d} transform={g.dx ? `translate(${g.dx} 0)` : undefined} />
      ))}
    </svg>
  );
}

export function TanentSpark({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="311 281 631 701" aria-hidden="true" fill="currentColor">
      <path d="M757 286 672 574 465 637 636 712 584 843 657 796 686 759 847 755 813 802 662 803 486 977 560 753 317 639 606 538Z M760 510 937 507 904 554 724 556Z M716 632 878 630 844 678 680 678Z" />
    </svg>
  );
}
