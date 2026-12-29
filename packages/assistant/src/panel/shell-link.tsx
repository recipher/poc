import { useContext } from "react";
import { Link } from "react-router";

import { BridgedShellUrl } from "./bridged-shell-url.ts";

export const linkClassName =
  "font-medium text-primary underline underline-offset-2";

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
