import { withoutShellParam } from "@poc/frame/shell";

import type { Where } from "../index.ts";

/**
 * Where the User is now: the current App (`current`, the Shell's), its
 * Location, from the Shell URL, and the page's title. The Shell mirrors its
 * App's Location and title behind React Router's back, so this reads them
 * from the window rather than the router.
 */
export function readWhere(current: string | undefined): Where {
  const app = current ?? "home";
  const { pathname, search, hash } = window.location;
  const prefix = `/${app}`;
  const path =
    pathname === prefix || pathname.startsWith(`${prefix}/`)
      ? pathname.slice(prefix.length) || "/"
      : pathname;
  return {
    app,
    location: path + withoutShellParam(search) + hash,
    pageTitle: document.title,
  };
}
