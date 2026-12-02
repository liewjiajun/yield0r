import { Sprite } from "@/components/ui/Sprite";

/** The chunky progress bar: one block per stage that has happened, no slide. */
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
          <span key={i} className="prog-slot">
            {i < done ? <Sprite name="block" scale={2} /> : null}
          </span>
        ))}
      </div>
    </div>
  );
}
