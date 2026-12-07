import type { Attribution } from "@/lib/types";

// CoinGecko asks for a visible text credit beside the data it covers (brand.coingecko.com attribution
// guide). Text only: their logos are never redrawn. These lines render in every load state.
export const CG_API_CREDIT: Attribution = { label: "Data by CoinGecko API", url: "https://www.coingecko.com/en/api" };
export const GT_POOL_CREDIT: Attribution = { label: "Pool data by GeckoTerminal", url: "https://www.geckoterminal.com" };
export const OUR_WORK = "Staking rates, risk levels and suggestions are worked out by yield0r, not CoinGecko.";

/** One quiet line of credit links directly under a data window, with an optional note after it. */
export function Credit({ pools = false, note }: { pools?: boolean; note?: string }) {
  const items = pools ? [CG_API_CREDIT, GT_POOL_CREDIT] : [CG_API_CREDIT];
  return (
    <p className="win-credit">
      {items.map((c, i) => (
        <span key={c.url}>
          {i > 0 ? " " : null}
          <a href={c.url} target="_blank" rel="noopener noreferrer">
            {c.label}
          </a>
          .
        </span>
      ))}
      {note ? <span> {note}</span> : null}
    </p>
  );
}
