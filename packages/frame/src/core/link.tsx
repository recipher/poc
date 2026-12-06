import type { MouseEvent, ReactNode } from "react";

import { navigateMessage } from "../message";
import { shellHref } from "../shell";
import { shellNavigates } from "./app";

export interface ShellLinkProps {
  /** The Shell's origin: undefined without a Shell, or in Isolation. */
  shellOrigin: string | undefined;
  /** The target App's slug, e.g. `account`. */
  app: string;
  /** The target's Location in that App, e.g. `/accounts/7?tab=notes`. */
  to: string;
  children: ReactNode;
  className?: string;
}

/** A click the browser would follow in place: no new tab or window, no download. */
function isPlainClick(event: MouseEvent) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * A link to a Location in another App, at the target's Shell URL in the top
 * window. While framed, and once the Shell has said it carries out
 * Navigation requests, a plain click asks the Shell to show the target
 * without reloading (`poc:navigate`). Every other click (a new tab, say)
 * follows the link. Without a Shell it's a disabled link, as the sidebar's
 * are in Isolation.
 */
export function ShellLink({
  shellOrigin,
  app,
  to,
  children,
  className,
}: ShellLinkProps) {
  if (!shellOrigin) {
    return (
      <a role="link" aria-disabled="true" className={className}>
        {children}
      </a>
    );
  }

  const origin = shellOrigin;
  const request = navigateMessage(app, to);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || !isPlainClick(event)) return;
    if (window.parent === window || !shellNavigates()) return;
    event.preventDefault();
    window.parent.postMessage(request, origin);
  }

  return (
    <a
      href={shellHref(origin, app, request)}
      target="_top"
      onClick={onClick}
      className={className}
    >
      {children}
    </a>
  );
}
