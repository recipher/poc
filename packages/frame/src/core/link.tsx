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
  /**
   * Something to do on every click that opens the link, such as marking a
   * Notification read. A plain click sends the Navigation request once it
   * settles, or after {@link OPEN_WAIT_MS} at most; any other click doesn't
   * wait for it.
   */
  onOpen?: () => unknown;
}

/** How long a plain click waits for `onOpen` before navigating anyway. */
export const OPEN_WAIT_MS = 1000;

/** Settles once `work` does, or after `ms`, whichever is first; never rejects. */
function settled(work: unknown, ms: number) {
  return Promise.race([
    Promise.resolve(work).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]);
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
  onOpen,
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
    if (event.defaultPrevented) return;
    const inPlace =
      isPlainClick(event) && window.parent !== window && shellNavigates();
    if (!inPlace) {
      onOpen?.();
      return;
    }

    event.preventDefault();
    const parent = window.parent;
    const navigate = () => parent.postMessage(request, origin);
    if (!onOpen) return navigate();
    void settled(onOpen(), OPEN_WAIT_MS).then(navigate);
  }

  // A middle click opens a new tab with `auxclick`, not `click`.
  function onAuxClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!event.defaultPrevented && event.button === 1) onOpen?.();
  }

  return (
    <a
      href={shellHref(origin, app, request)}
      target="_top"
      onClick={onClick}
      onAuxClick={onAuxClick}
      className={className}
    >
      {children}
    </a>
  );
}
