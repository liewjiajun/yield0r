import type { ReactNode } from "react";

interface Props {
  title: ReactNode;
  /** Id for the title, so a section or dialog can point aria-labelledby at it. */
  titleId?: string;
  children: ReactNode;
  /** A short line in the sunken status bar at the bottom, like the source of the data. */
  status?: ReactNode;
  /** A data credit line under everything else. It shows in every load state. */
  credit?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
  as?: "section" | "div";
}

/** A Windows 95 window: grey face, raised bevel, royal title bar, square close box. */
export function Window({ title, titleId, children, status, credit, onClose, closeLabel = "Close", className, as = "section" }: Props) {
  const Tag = as;
  return (
    <Tag className={`win grey raised ${className ?? ""}`} aria-labelledby={titleId}>
      <div className="win-bar">
        <h2 className="win-title" id={titleId}>
          {title}
        </h2>
        {onClose ? (
          <button type="button" className="win-close raised" onClick={onClose} aria-label={closeLabel}>
            <span aria-hidden="true">X</span>
          </button>
        ) : null}
      </div>
      <div className="win-body">{children}</div>
      {status ? <div className="win-status sunken">{status}</div> : null}
      {credit}
    </Tag>
  );
}
