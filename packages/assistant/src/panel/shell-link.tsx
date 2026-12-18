import { useContext } from "react";
import { Link } from "react-router";

import { BridgedShellUrl } from "./bridged-shell-url.ts";

/** How a link in the panel looks: a {@link ShellLink}, or a plain one. */
export const linkClassName =
  "font-medium text-primary underline underline-offset-2";

/**
 * A link to the Shell path `to`: it navigates in place with React Router,
 * so the panel stays open, and in a Bridged Shell (`BridgedShellUrl`)
 * leaves the Bridge for its Shell URL instead.
 */
export function ShellLink({
  to,
  children,
}: {
  to: string;
  children: React.ReactNode;
}) {
  const bridgedShellUrl = useContext(BridgedShellUrl);
  const className = linkClassName;
  if (bridgedShellUrl) {
    // In a Bridge, leave its frame for the Shell URL, as ShellLayout's App
    // links do.
    return (
      <a
        href={new URL(to, bridgedShellUrl).href}
        target="_top"
        className={className}
      >
        {children}
      </a>
    );
  }
  // Link leaves modified clicks to the browser.
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}
