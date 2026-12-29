"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import * as core from "./core/app";
import { ShellLink as CoreShellLink, type ShellLinkProps } from "./core/link";
import type { ThemeMessage } from "./message";

function onHashChange(changed: () => void) {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

function touchesTitle(record: MutationRecord) {
  const isTitle = (node: Node | null) => node?.nodeName === "TITLE";
  return (
    isTitle(record.target) ||
    isTitle(record.target.parentNode) ||
    [...record.addedNodes, ...record.removedNodes].some(isTitle)
  );
}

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

export function ShellLink(props: ShellLinkProps) {
  return <CoreShellLink {...props} />;
}

export type { ShellLinkProps } from "./core/link";

export function useShellTheme(
  shellOrigin: string | undefined,
  onTheme: (theme: ThemeMessage["theme"]) => void,
) {
  core.useShellTheme(shellOrigin, onTheme);
}
