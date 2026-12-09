import { createContext, useContext } from "react";
import type { Link, NavLink } from "react-router";

/**
 * React Router's link components, for an entry whose `AppLink` is a `to`.
 * The chrome takes them from its caller, `AppLayout`'s `router`, rather
 * than importing `react-router`, so an App that never gives a `to` (the
 * Next.js Apps, every App in Isolation) doesn't ship the router.
 */
export type RouterLinks = { Link: typeof Link; NavLink: typeof NavLink };

export const RouterLinksContext = createContext<RouterLinks | undefined>(
  undefined,
);

/** The router's links, which a `to` entry can't be drawn without. */
export function useRouterLinks(): RouterLinks {
  const links = useContext(RouterLinksContext);
  if (!links) {
    throw new Error("A `to` link needs AppLayout's `router`.");
  }
  return links;
}
