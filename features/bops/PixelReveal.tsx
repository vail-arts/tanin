/**
 * Pixel-grid reveal over a response card: ink cells cover the card and clear in a diagonal wave, leaving the
 * content in place. The cells are an overlay, so the content itself is never animated to invisible.
 */
export function PixelReveal({ cols = 10, rows = 6 }: { cols?: number; rows?: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid overflow-hidden rounded-[inherit]" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
      {Array.from({ length: cols * rows }, (_, i) => {
        const x = i % cols;
        const y = Math.floor(i / cols);
        return <span key={i} className="tn-pixel bg-ink" style={{ animationDelay: `${(cols - x + rows - y) * 18}ms` }} />;
      })}
    </div>
  );
}
