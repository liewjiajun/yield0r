import type { CSSProperties } from "react";
import { spriteSpec, type SpriteName } from "@/lib/client/sprites";

type Scale = 2 | 4 | 8;

interface Props {
  name: SpriteName;
  scale?: Scale;
  /** Accessible name. Defaults to the contract's alt text; an empty string makes it decorative. */
  label?: string;
  className?: string;
  /** Play the strip. Off by default for anything that is not identity or loading. */
  play?: boolean;
}

/**
 * One pixel sprite from public/px. The box keeps its size even when the file has not arrived,
 * so a missing PNG never moves the layout.
 */
export function Sprite({ name, scale = 2, label, className, play = true }: Props) {
  const s = spriteSpec(name);
  const w = s.w * scale;
  const h = s.h * scale;
  const strip = w * s.frames;
  const animated = play && s.frames > 1 && s.ms > 0;
  const style = {
    width: `${w}px`,
    height: `${h}px`,
    backgroundImage: `url(/px/${name}.png)`,
    backgroundSize: `${strip}px ${h}px`,
    "--strip": `-${strip}px`,
    "--n": s.frames,
    "--dur": `${s.frames * s.ms}ms`,
  } as CSSProperties;
  const name_ = label ?? s.alt;
  const cls = ["sprite", animated ? "sprite-play" : "", className ?? ""].join(" ").trim();
  if (!name_) return <span className={cls} style={style} aria-hidden="true" />;
  return <span className={cls} style={style} role="img" aria-label={name_} />;
}
