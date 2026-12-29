import type { MouseEvent, ReactNode } from "react";

import { isPlainClick } from "../click";
import { navigateMessage } from "../message";
import { shellHref } from "../shell";
import { shellNavigates } from "./app";

export interface ShellLinkProps {
  shellOrigin: string | undefined;
  app: string;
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

export const OPEN_WAIT_MS = 1000;

function settled(work: unknown, ms: number) {
  return Promise.race([
    Promise.resolve(work).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]);
}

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
