import type { ReactNode } from "react";
import type { Attribution } from "@/lib/types";
import { CG_API_CREDIT } from "./Credit";
import { runs } from "@/components/ui/pixelPath";

// The X mark, drawn by hand on a 16 x 16 grid in the site's pixel style: a thick stroke from top left
// to bottom right, a thin one from top right to bottom left. Nothing is loaded from X.
const X_MARK = [
  "................",
  ".xxxx.......xx..",
  "..xxxx.....xx...",
  "...xxxx...xx....",
  "....xxxx.xx.....",
  ".....xxxxx......",
  "......xxxx......",
  ".....xxxxxx.....",
  "....xx.xxxx.....",
  "...xx...xxxx....",
  "..xx.....xxxx...",
  ".xx.......xxxx..",
  "xx.........xxxx.",
  "................",
  "................",
  "................",
];
const X_PATH = runs(X_MARK, "x");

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
      <p className="maker">
        <span>Created by</span>
        <a className="btn raised btn-small maker-link" href={MAKER_URL} target="_blank" rel="noopener noreferrer">
          <span className="btn-label">
            <svg className="maker-x" viewBox="0 0 16 16" width="24" height="24" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
              <path d={X_PATH} />
            </svg>
            @jjonlydown
            <span className="sr"> on X (opens in a new tab)</span>
          </span>
        </a>
      </p>
    </footer>
  );
}
