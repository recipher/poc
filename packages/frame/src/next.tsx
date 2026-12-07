"use client";

/**
 * `@poc/frame`'s Next.js adapter, in the browser (ADR 0009): the App-side
 * hooks, for a client component under the root layout, which passes them the
 * Shell's origin from `frameData` (`@poc/frame/next.server`).
 */
import { usePathname, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import * as core from "./core/app";
import { ShellLink as CoreShellLink, type ShellLinkProps } from "./core/link";
import type { ThemeMessage } from "./message";

function onHashChange(changed: () => void) {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

/** Whether a change in the head touched a `<title>`, or the text in one. */
function touchesTitle(record: MutationRecord) {
  const isTitle = (node: Node | null) => node?.nodeName === "TITLE";
  return (
    isTitle(record.target) ||
    isTitle(record.target.parentNode) ||
    [...record.addedNodes, ...record.removedNodes].some(isTitle)
  );
}

/**
 * Calls `changed` whenever the document's title may have changed: a
 * `<title>` in the head added, removed or edited, as React does when a page
 * renders one. Any other change in the head is ignored.
 */
function onTitleChange(changed: () => void) {
  const observer = new MutationObserver((records) => {
    if (records.some(touchesTitle)) changed();
  });
  observer.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return () => observer.disconnect();
}

/**
 * For a client component under the App's root layout, rendered on every
 * page and on the not-found and error pages: tells the Shell at
 * `shellOrigin` where the App is (a Location report) after every navigation,
 * a change of fragment included, and whenever the Shell asks. Does nothing
 * at the top level or without a Shell origin.
 *
 * Next's router tracks the path and query but not the fragment, and updates
 * the browser's address only once it has rendered the new page, so each
 * report reads the whole Location from the browser as it's sent, after that.
 * The router's path and query, and the browser's fragment, say when, and so
 * does the title: a client page often sets it after rendering, once its data
 * arrives, where a React Router App's loader has it before the navigation.
 */
export function useShellReport(shellOrigin: string | undefined) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const hash = useSyncExternalStore(
    onHashChange,
    () => window.location.hash,
    () => "",
  );

  const title = useSyncExternalStore(
    onTitleChange,
    () => document.title,
    () => "",
  );

  core.useBrowserLocationReport(shellOrigin, [pathname, search, hash, title]);
}

/**
 * A link to `to`, a Location in the App at `app`, at its Shell URL on
 * `shellOrigin`, which a server component passes in from `frameData`
 * (`@poc/frame/next.server`), as for {@link useShellReport}. While framed, a
 * plain click asks the Shell to show it without reloading (`poc:navigate`);
 * every other click follows the link. Disabled without a Shell origin, so in
 * Isolation. Needs {@link useShellReport} mounted, which hears whether the
 * Shell carries out Navigation requests.
 */
export function ShellLink(props: ShellLinkProps) {
  return <CoreShellLink {...props} />;
}

export type { ShellLinkProps } from "./core/link";

/**
 * Beside {@link useShellReport}: calls `onTheme` with each theme the Shell at
 * `shellOrigin` sends (`poc:theme`, ADR 0007), `null` meaning the system's.
 * Inert without a Shell origin, so in Isolation. Each App passes
 * `@poc/chrome`'s `chooseTheme`.
 */
export function useShellTheme(
  shellOrigin: string | undefined,
  onTheme: (theme: ThemeMessage["theme"]) => void,
) {
  core.useShellTheme(shellOrigin, onTheme);
}
