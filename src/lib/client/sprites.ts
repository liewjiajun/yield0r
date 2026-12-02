import sheet from "@/lib/sprites.json";

export interface SpriteSpec {
  w: number;
  h: number;
  frames: number;
  ms: number;
  alt: string;
  about: string;
}

export type SpriteName = Exclude<keyof typeof sheet, "_note">;

export function spriteSpec(name: SpriteName): SpriteSpec {
  return sheet[name] as SpriteSpec;
}
