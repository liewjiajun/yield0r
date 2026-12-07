import "@/components/app/ux.css";

/** Notes from the data sources, folded to one line with their count. Nothing shows when there are none. */
export function Notes({ notes, className }: { notes: string[]; className?: string }) {
  if (notes.length === 0) return null;
  return (
    <details className={`fold notes ${className ?? ""}`}>
      <summary>
        <span className="fold-label">Notes on this list from the data sources ({notes.length})</span>
      </summary>
      <ul className="dots">
        {notes.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </details>
  );
}
