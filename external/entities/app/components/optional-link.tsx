import type { ReactNode } from "react";
import { Link } from "react-router";

/**
 * `children` linked to `to` when `linked`, else as plain text: for a link
 * into a page only some Users may open, such as an Administrator's
 * (ADR 0062), so the rest see the name without a link that refuses them.
 */
export function OptionalLink({
  to,
  linked,
  children,
}: {
  to: string;
  linked: boolean;
  children: ReactNode;
}) {
  if (!linked) return children;
  return (
    <Link to={to} className="underline">
      {children}
    </Link>
  );
}
