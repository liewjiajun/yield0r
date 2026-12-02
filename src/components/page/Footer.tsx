import type { Attribution } from "@/lib/types";

/** Footer: the custody promise, the plain warning, and the data credits as text links. */
export function Footer({ credits }: { credits: Attribution[] }) {
  return (
    <footer className="foot">
      <div className="rule" aria-hidden="true" />
      <p>yield0r never holds your money and never sees your keys. Your wallet signs every move.</p>
      <p>Rates change. A higher rate usually means more risk. This is not financial advice.</p>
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
        <p className="credits-wait">Data credits appear when the rates have loaded.</p>
      )}
    </footer>
  );
}
