// Amounts: decimal strings in whole coins, and integers in the smallest unit. No floating point on money.

/** "1250.5" with 6 decimals -> BigInt(1250500000). Extra decimals are cut, not rounded. Null when not a number. */
export function toRaw(whole: string, decimals: number): bigint | null {
  const s = whole.trim();
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const [i = '', f = ''] = s.split('.');
  const frac = (f + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt((i || '0') + frac);
}

/** BigInt(1250500000) with 6 decimals -> "1250.5". Never uses exponent notation. */
export function toWhole(raw: bigint, decimals: number): string {
  const neg = raw < BigInt(0);
  const s = (neg ? -raw : raw).toString().padStart(decimals + 1, '0');
  const i = s.slice(0, s.length - decimals);
  const f = decimals > 0 ? s.slice(s.length - decimals).replace(/0+$/, '') : '';
  return (neg ? '-' : '') + i + (f ? `.${f}` : '');
}

/** For display and USD maths only, never for amounts sent to a protocol. */
export function rawToNumber(raw: bigint, decimals: number): number {
  return Number(toWhole(raw, decimals));
}

/** "1250.5" -> "1,250.5" for labels. Keeps up to 6 decimals. */
export function pretty(whole: string): string {
  const [i, f] = whole.split('.');
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = f ? f.slice(0, 6).replace(/0+$/, '') : '';
  return grouped + (frac ? `.${frac}` : '');
}

/** Kamino reports amounts with many digits. Cut them down to what the coin can hold, rounding down. */
export function wholeFloor(whole: string, decimals: number): string {
  const raw = toRaw(whole, decimals);
  return raw === null ? '0' : toWhole(raw, decimals);
}

export const LAMPORTS_PER_SOL = 1_000_000_000;
