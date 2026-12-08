/** The chunky progress bar: the stages share the full width, one filled block per stage that has happened, no slide. */
export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="prog">
      <div
        className="prog-bar sunken"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={label}
      >
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={i < done ? "prog-slot on" : "prog-slot"} />
        ))}
      </div>
    </div>
  );
}
