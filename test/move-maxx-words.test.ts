// The action is called "maxx". No sentence the server sends may use "move" as the name of the action.
// The ordinary verb stays only where its subject is the coins, the money or a price, listed below.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { tooLargeText } from '../src/lib/server/move/planParts';
import { plainError } from '../src/lib/server/move/simulate';
import { NO_ROUTE_TEXT } from '../src/lib/server/move/plan';

const ROOTS = ['src/lib/server', 'src/app/api'];
const MOVE = /\bmov(e|es|ed|ing)\b/i;
/** The ordinary verb, with the coins, the money or a price doing the moving. Never the action. */
const ALLOWED = [
  /money moves in or out/,
  /could move the price/,
  /The price moved more than the slippage allows/,
  /[Nn]othing moved/,
  /SOL can move from this wallet/,
  /would move or hand over coins/,
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

/** Every string and template text in a file that reads as a sentence, with logging tags and import paths left out. */
function sentences(path: string): string[] {
  const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isCallExpression(n) && /^console\./.test(n.expression.getText(src))) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(n.text);
    else if (ts.isTemplateExpression(n)) out.push([n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join('…'));
    ts.forEachChild(n, visit);
  };
  visit(src);
  return out.filter((s) => / /.test(s) && /[A-Za-z]/.test(s));
}

const bad = (s: string) => MOVE.test(ALLOWED.reduce((t, a) => t.replace(a, ''), s));

describe('server sentences say "maxx", never "move", for the action', () => {
  const all = ROOTS.flatMap(files).flatMap((f) => sentences(f).map((s) => ({ f, s })));

  it('reads the sentences of the move builders, the portfolio and the routes', () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.some((x) => /refused this maxx for safety/.test(x.s))).toBe(true);
    expect(all.some((x) => /no maxx is suggested for it/.test(x.s))).toBe(true);
    expect(all.some((x) => x.f.includes('api') && /maxx request is empty/.test(x.s))).toBe(true);
  });

  it('no sentence names the action "move"', () => {
    expect(all.filter((x) => bad(x.s)).map((x) => `${x.f}: ${x.s}`)).toEqual([]);
  });

  it('the allowed verbs still say whether coins left the wallet', () => {
    const joined = all.map((x) => x.s).join('\n');
    expect(joined).toMatch(/Nothing moved\. Make a new plan\./);
    expect(joined).toMatch(/It expired before it landed\. Nothing moved\./);
  });

  it('the built sentences read "maxx"', () => {
    expect(tooLargeText()).toBe('This maxx is too large to fit in three Solana transactions.');
    expect(NO_ROUTE_TEXT).toBe('Jupiter has no swap route for this maxx right now. Try again in a minute, or pick another place.');
    for (const [err, logs] of [
      [{ InstructionError: [0, 'InvalidAccountForFee'] }, []],
      ['InsufficientFundsForRent', []],
      [{}, ['Program log: insufficient lamports']],
      [{}, ['exceeded CUs meter at BPF instruction']],
    ] as const) {
      const s = plainError(err, [...logs]);
      expect(s).toMatch(/maxx/);
      expect(bad(s)).toBe(false);
    }
  });
});
