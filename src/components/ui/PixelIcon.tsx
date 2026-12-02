"use client";

import { useEffect, useRef, useState } from "react";

interface Props {
  src?: string | null;
  symbol: string;
  /** Accessible name. Defaults to the symbol; pass "" when the symbol is written next to it. */
  label?: string;
}

/**
 * Outside logos join the pixel system: drawn into a 16x16 canvas, shown at 32px pixelated.
 * No image, or one that fails or cannot be read: the first letter of the symbol in a bevel box.
 */
export function PixelIcon({ src, symbol, label = "" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(!src);

  useEffect(() => {
    if (!src) return;
    let gone = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = ref.current;
      const ctx = c?.getContext("2d");
      if (gone || !c || !ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, 16, 16);
      ctx.drawImage(img, 0, 0, 16, 16);
    };
    img.onerror = () => {
      if (!gone) setFailed(true);
    };
    img.src = src;
    return () => {
      gone = true;
    };
  }, [src]);

  if (failed) {
    return (
      <span className="picon picon-letter raised" role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
        {symbol.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <canvas
      ref={ref}
      width={16}
      height={16}
      className="picon"
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    />
  );
}
