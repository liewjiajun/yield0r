"use client";

import { useId, useState, type FormEvent } from "react";
import type { Holding } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { halfAmount, maxAmount, parseAmount, sameAmount } from "@/lib/client/amount";
import "./amount.css";

interface Props {
  holding: Holding;
  /** The amount the current plan is for, in whole coins or "max". */
  planned: string;
  /** Ask for a new plan for this amount, in whole coins or "max". */
  onAmount: (amount: string) => void;
  /** What the field starts with, when it is not the planned amount. Only /lab samples set it. */
  draft?: string;
  /** The amount the request asked for: whole coins or "max". The plan's own figure can differ a little from it. */
  asked?: string;
}

/** The amount the plan starts at: the plan's own amount, else the one asked for, else the most that can move. */
export function plannedAmount(holding: Holding, inAmount: string | undefined, asked: string): string {
  if (inAmount) return inAmount;
  return asked === "max" ? maxAmount(holding) : asked;
}

/** What the Update button may do with this text: the amount to plan, the sentence to show, or nothing new. */
export function amountCheck(text: string, holding: Holding, planned: string, asked?: string): { amount: string | null; error: string | null } {
  const p = parseAmount(text, holding);
  if (!p.ok) return { amount: null, error: p.error };
  // Interest lands between the wallet reading and the plan, so a plan for everything can show a hair more than
  // Max fills in. Asking for everything again is not a new amount.
  if (asked !== undefined && p.amount === asked) return { amount: null, error: null };
  return { amount: sameAmount(p.amount, planned, holding) ? null : p.amount, error: null };
}

/** One row above the plan: how much of the holding moves, with Half, Max and Update. */
export function AmountBox({ holding, planned, onAmount, draft, asked }: Props) {
  const shown = planned === "max" ? maxAmount(holding) : planned;
  const [text, setText] = useState(draft ?? shown);
  const id = useId();
  const errId = `${id}-err`;
  // The planned amount, as it stands, is never an error: a live balance can be a little above the one the wallet read.
  const { amount, error } = text === shown ? { amount: null, error: null } : amountCheck(text, holding, planned, asked);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (amount) onAmount(amount);
  };
  return (
    <form className="amt" onSubmit={submit} noValidate>
      <div className="amt-row">
        <label htmlFor={id} className="amt-label">
          Amount
        </label>
        <span className="amt-input">
          <input
            id={id}
            className="field sunken num"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : undefined}
          />
          <span className="amt-sym">{holding.token.symbol}</span>
        </span>
        <span className="amt-btns">
          <Button small onClick={() => setText(halfAmount(holding))}>Half</Button>
          <Button small onClick={() => setText(maxAmount(holding))}>Max</Button>
          <Button small type="submit" disabled={!amount}>Update</Button>
        </span>
      </div>
      {error ? (
        <p id={errId} role="alert" className="amt-err field-err">
          {error}
        </p>
      ) : null}
    </form>
  );
}
