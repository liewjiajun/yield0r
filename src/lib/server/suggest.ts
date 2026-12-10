// Suggestions: for each holding, better venues of the same family (SPEC "Family rule").
// A venue qualifies when yield0r can move money there, it carries no danger flag, and its rate
// beats the current one by at least 0.1 points. Best three per holding, best first.
import type { Holding, Suggestion, Venue } from '../types';
import { isDanger } from './risk';

export const MIN_GAIN_PTS = 0.1;
export const MAX_PER_HOLDING = 3;

/** The coin a venue leaves you holding exposure to: the staking coin for 'lst', else the deposit. */
export function venueCoin(v: Venue): { mint: string; symbol: string } {
  if (v.protocol === 'lst' && v.receipt) return { mint: v.receipt.mint, symbol: v.receipt.symbol };
  return { mint: v.deposit.mint, symbol: v.deposit.symbol };
}

/** Whether a holding may move to a venue under the family rule. */
export function sameFamily(h: Holding, v: Venue): boolean {
  if (h.token.family !== v.family) return false;
  if (h.token.family === 'OTHER') return venueCoin(v).mint === h.token.mint;
  return true;
}

function pts(n: number): string {
  return `${n.toFixed(2)} ${Math.abs(n - 1) < 0.005 ? 'point' : 'points'}`;
}

export function noteFor(h: Holding, v: Venue, gain: number): string {
  const to = venueCoin(v);
  const where = v.protocol === 'lst' ? `${to.symbol} staking` : `${v.protocolName}`;
  if (to.mint === h.token.mint) {
    return `Maxxing your ${h.token.symbol} to ${where} would earn ${pts(gain)} more a year, with no change of coin.`;
  }
  if (h.token.family === 'USD') {
    return `Swapping your ${h.token.symbol} for ${to.symbol} on ${where} would earn ${pts(gain)} more a year, and ${to.symbol} has a different issuer from ${h.token.symbol}.`;
  }
  return `Swapping your ${h.token.symbol} for ${to.symbol} on ${where} would earn ${pts(gain)} more a year, and you would hold ${to.symbol} instead of ${h.token.symbol}.`;
}

export function suggestFor(h: Holding, venues: Venue[]): Suggestion[] {
  // A pool share is moved only when the user picks a move. Its fee yield is not a personal rate to compare.
  if (h.protocol === 'raydium-lp' || h.lp) return [];
  const all = venues
    .filter((v) => v.actionable && !v.rateUnknown && v.protocol !== 'watch' && v.id !== h.venueId && sameFamily(h, v) && !isDanger(v.risk))
    .map((v) => ({ v, gain: v.rate.apy - h.currentApy }))
    .filter((c) => c.gain >= MIN_GAIN_PTS);
  // Holding a staking coin is simpler than lending it. Lending it is offered only when that adds 0.1 points or more.
  const holdRate = new Map(all.filter((c) => c.v.protocol === 'lst').map((c) => [venueCoin(c.v).mint, c.v.rate.apy]));
  const candidates = all
    .filter((c) => {
      const hold = c.v.protocol === 'lst' ? undefined : holdRate.get(venueCoin(c.v).mint);
      return hold === undefined || c.v.rate.apy - hold >= MIN_GAIN_PTS;
    })
    .sort((a, b) => b.gain - a.gain)
    .slice(0, MAX_PER_HOLDING);
  return candidates.map(({ v, gain }) => ({
    holdingId: h.id,
    venueId: v.id,
    apyGain: gain,
    extraPerYearUsd: h.usd === null ? null : (h.usd * gain) / 100,
    sameAsset: venueCoin(v).mint === h.token.mint,
    note: noteFor(h, v, gain),
  }));
}

/** Suggestions for every holding, grouped by holding in the order given, best first within each. */
export function suggestAll(holdings: Holding[], venues: Venue[]): Suggestion[] {
  return holdings.flatMap((h) => suggestFor(h, venues));
}

/** Why a holding has no suggestion, in one plain sentence. */
export function noSuggestionReason(h: Holding, venues: Venue[]): string {
  const family = venues.filter((v) => v.actionable && !v.rateUnknown && v.protocol !== 'watch' && sameFamily(h, v));
  if (family.length === 0) return `yield0r has no venue it can maxx ${h.token.symbol} to yet.`;
  const safe = family.filter((v) => !isDanger(v.risk));
  if (safe.length === 0) return `Every venue for ${h.token.symbol} carries a danger flag, so none is suggested.`;
  const best = safe.reduce((a, b) => (b.rate.apy > a.rate.apy ? b : a));
  if (best.id === h.venueId) return `Your ${h.token.symbol} already sits in the best venue yield0r can maxx it to.`;
  return `No venue beats your ${h.token.symbol}'s current ${h.currentApy.toFixed(2)}% by ${MIN_GAIN_PTS} points or more (the best is ${best.rate.apy.toFixed(2)}%).`;
}
