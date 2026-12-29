import { withoutShellParam } from "@poc/frame/shell";

import type { Where } from "../index.ts";

/** Reads Location and title from `window` because the Shell mirrors them behind React Router's back. */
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
