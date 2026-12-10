import type { ReactNode } from "react";
import type { Attribution } from "@/lib/types";
import { CG_API_CREDIT } from "./Credit";

export const LEGAL = "yield0r is not responsible for any losses. Nothing here is financial advice. Use yield0r at your own risk.";
export const MAKER_URL = "https://x.com/jjonlydown";
const CUSTODY = "yield0r never holds your money and never sees your keys. Your wallet signs every maxx.";

/**
 * The CoinGecko credit first, always, then every other source the loaded data names. CoinGecko's
 * own label from the server is folded into the one credit, so it is never listed twice.
 */
export function footerCredits(credits: Attribution[]): Attribution[] {
  const seen = new Set([CG_API_CREDIT.url]);
  const out = [CG_API_CREDIT];
  for (const c of credits) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}

/** Footer: the page's own line, the legal line, the maker, and the data credits as text links. */
export function Footer({ credits, lead = CUSTODY }: { credits: Attribution[]; lead?: ReactNode }) {
  return (
    <footer className="foot">
      <div className="rule" aria-hidden="true" />
      <p>{lead}</p>
      <p>{LEGAL}</p>
      <ul className="credits" aria-label="Data credits">
        {footerCredits(credits).map((c) => (
          <li key={c.url + c.label}>
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              {c.label}
            </a>
          </li>
        ))}
      </ul>
      <p>
        Created by{" "}
        <a href={MAKER_URL} target="_blank" rel="noopener noreferrer">
          @jjonlydown
        </a>
      </p>
    </footer>
  );
}
