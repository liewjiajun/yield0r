// One move, built and tested on mainnet without signing or sending anything. For checking a single path by hand:
//   MOVE='{"wallet":"<address>","from":["jupiter-lend","USDC"],"to":["wallet","USDC"],"amount":"10"}' npx vitest run test/live/move-one.live.test.ts
// A Kamino leg takes a third item: ["kamino-lend","USDC",{"market":"<market>","reserve":"<reserve>"}].
import { it } from 'vitest';
import registry from '../../src/lib/registry.json';
import type { MoveLeg, MoveRequest } from '../../src/lib/types';
import { buildPlan, planBytes } from '../../src/lib/server/move/plan';

type LegSpec = [MoveLeg['protocol'], string, MoveLeg['kamino']?];
interface Spec { wallet: string; from: LegSpec; to: LegSpec; amount: string }

function leg([protocol, symbol, kamino]: LegSpec): MoveLeg {
  const t = registry.tokens.find((x) => x.symbol === symbol);
  if (!t) throw new Error(`${symbol} is not in the registry`);
  return { protocol, mint: t.mint, decimals: t.decimals, symbol: t.symbol, ...(kamino ? { kamino } : {}) };
}

it.skipIf(!process.env.MOVE)('builds and tests one move', async () => {
  const spec = JSON.parse(process.env.MOVE!) as Spec;
  const req: MoveRequest = { wallet: spec.wallet, from: leg(spec.from), to: leg(spec.to), amount: spec.amount };
  const p = await buildPlan(req);
  console.log(JSON.stringify({ ...p, transactions: undefined, bytes: planBytes(p) }, null, 1));
}, 300_000);
