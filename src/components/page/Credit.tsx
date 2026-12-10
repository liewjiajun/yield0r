import type { Attribution } from "@/lib/types";

// CoinGecko asks for a visible text credit beside the data it covers (brand.coingecko.com attribution
// guide). Text only: their logos are never redrawn. These lines render in every load state.
export const CG_API_CREDIT: Attribution = { label: "Data by CoinGecko API", url: "https://www.coingecko.com/en/api" };
export const GT_POOL_CREDIT: Attribution = { label: "Pool data by GeckoTerminal", url: "https://www.geckoterminal.com" };
export const OUR_WORK = "Rates shown are from data. yield0r is not responsible for losses. Do your own research.";

const link = (c: Attribution, text = c.label) => (
  <a href={c.url} target="_blank" rel="noopener noreferrer">
    {text}
  </a>
);

/**
 * One quiet line of credit links directly under a data window, with an optional note after it.
 * `joined` reads as one sentence: "Data by CoinGecko API and GeckoTerminal."
 */
export function Credit({ pools = false, note, joined = false }: { pools?: boolean; note?: string; joined?: boolean }) {
  if (pools && joined) {
    return (
      <p className="win-credit">
        {link(CG_API_CREDIT)} and {link(GT_POOL_CREDIT, "GeckoTerminal")}.{note ? <span> {note}</span> : null}
      </p>
    );
  }
  const items = pools ? [CG_API_CREDIT, GT_POOL_CREDIT] : [CG_API_CREDIT];
  return (
    <p className="win-credit">
      {items.map((c, i) => (
        <span key={c.url}>
          {i > 0 ? " " : null}
          {link(c)}.
        </span>
      ))}
      {note ? <span> {note}</span> : null}
    </p>
  );
}
