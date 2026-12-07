"use client";

import Link from "next/link";
import { Sprite } from "@/components/ui/Sprite";
import { ThemeSwitch } from "@/components/page/ThemeSwitch";
import { StopAnimations } from "@/components/page/StopAnimations";
import { poolCredits } from "./credits";
import { PoolsWindow } from "./PoolsWindow";
import { usePools } from "./usePools";
import "./pools.css";

/** The pool comparison page. Live data only, read once on open. No wallet, no moves. */
export function PoolsPage() {
  const { load, retry } = usePools();
  const credits = load.state === "ok" ? poolCredits(load.data) : [];
  return (
    <div className="page">
      <a className="skip" href="#compare-pools">
        Skip to the pools
      </a>
      <header className="top pools-top">
        <div className="top-brand">
          <p className="top-name">
            <Link href="/" className="pools-home">
              <Sprite name="wordmark" scale={4} label="yield0r" />
              <span className="sr"> home page</span>
            </Link>
          </p>
          <h1 className="top-line">Top Solana liquidity pools by fee yield.</h1>
        </div>
        <div className="top-theme">
          <ThemeSwitch />
        </div>
        <div className="top-tools">
          <nav aria-label="Pages">
            <Link className="btn raised btn-small" href="/#compare-rates">
              <span className="btn-label">Back to the rates</span>
            </Link>
          </nav>
          <StopAnimations />
        </div>
      </header>
      <main id="main" className="main">
        <PoolsWindow load={load} onRetry={retry} />
      </main>
      <footer className="foot">
        <div className="rule" aria-hidden="true" />
        <p>Pool figures change by the minute. A pool can lose value against holding its coins. This is not financial advice.</p>
        {credits.length > 0 ? (
          <ul className="credits" aria-label="Data credits">
            {credits.map((c) => (
              <li key={c.url + c.label}>
                <a href={c.url} target="_blank" rel="noopener noreferrer">
                  {c.label}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="credits-wait">Data credits appear when the pools have loaded.</p>
        )}
      </footer>
    </div>
  );
}
