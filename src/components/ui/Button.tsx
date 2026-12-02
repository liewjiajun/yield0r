import type { ButtonHTMLAttributes, ReactNode } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  /** primary: royal face, for the one thing to do next. */
  kind?: "plain" | "primary";
  /** Blink at 1 Hz: only for the one thing the user must do next. */
  blink?: boolean;
  small?: boolean;
}

/** A bevelled push button. Pressing swaps to the sunken bevel and nudges the label 2px. */
export function Button({ children, kind = "plain", blink = false, small = false, className, type = "button", ...rest }: Props) {
  const cls = ["btn", "raised", kind === "primary" ? "btn-primary" : "", small ? "btn-small" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type} className={cls} {...rest}>
      <span className={blink ? "btn-label blink" : "btn-label"}>{children}</span>
    </button>
  );
}

interface LinkProps {
  href: string;
  children: ReactNode;
  className?: string;
}

/** A link dressed as a button, for actions that leave the page. */
export function ButtonLink({ href, children, className }: LinkProps) {
  return (
    <a className={`btn raised ${className ?? ""}`} href={href} target="_blank" rel="noopener noreferrer">
      <span className="btn-label">{children}</span>
    </a>
  );
}
