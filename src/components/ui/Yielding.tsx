import "./yielding.css";

export const YIELDING_CAPTION = "ahhh im yieldinggggg";
export const YIELDING_ALT = "Wojak crying with joy";

/**
 * The wojak meme that marks a finished maxx: in the explainer, as the pay off of the three steps, and on
 * the done screen of a real maxx. Never on a failure, a partial or a practice run. Still, no motion.
 */
export function Yielding() {
  return (
    <figure className="yielding">
      {/* A plain img on purpose: the art is 96 pixels and must stay pixelated, not resampled. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="yielding-img" src="/wojak/yielding.png" width={192} height={192} alt={YIELDING_ALT} />
      <figcaption className="yielding-cap">{YIELDING_CAPTION}</figcaption>
    </figure>
  );
}
