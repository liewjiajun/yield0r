import type { Metadata } from "next";
import { PoolsPage } from "@/components/pools/PoolsPage";

export const metadata: Metadata = {
  title: "yield0r: compare Solana liquidity pools",
  description: "Compare liquidity, volume, fees and incentives in Solana liquidity pools, each with its source and time. Compare only.",
};

// The shell is static. Pools are fetched in the browser once the page loads.
export default function Pools() {
  return <PoolsPage />;
}
