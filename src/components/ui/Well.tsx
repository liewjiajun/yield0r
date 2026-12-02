import type { ReactNode } from "react";

interface Props {
  children: ReactNode;
  className?: string;
  /** Role for state messages: "status" for loading and empty, "alert" for errors. */
  role?: "status" | "alert";
  id?: string;
}

/** A sunken well with the dark ground inside. Every loading, empty and error message lives in one. */
export function Well({ children, className, role, id }: Props) {
  return (
    <div className={`well dark sunken ${className ?? ""}`} role={role} id={id}>
      {children}
    </div>
  );
}
