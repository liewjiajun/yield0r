"use client";

import Link from "next/link";
import { Sprite } from "@/components/ui/Sprite";
import { ThemeSwitch } from "@/components/page/ThemeSwitch";
import { Footer } from "@/components/page/Footer";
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
        </div>
      </header>
      <main id="main" className="main">
        <PoolsWindow load={load} onRetry={retry} />
      </main>
      <Footer credits={credits} lead="Pool figures change by the minute. A pool can lose value against holding its coins." />
    </div>
  );
}
