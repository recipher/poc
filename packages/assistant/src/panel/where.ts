import { findApp } from "@poc/chrome/apps";
import { withoutShellParam } from "@poc/frame/shell";
import { useCallback, useEffect, useState } from "react";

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

/** How often an open panel rereads where the User is, in ms. */
const rereadEveryMs = 500;

/**
 * Where the User is, for the location chip: read after hydration and,
 * while `watching`, every half second, since the App's Location changes
 * without the Shell rendering. `read()` reads it afresh, for a send.
 */
export function useWhere(current: string | undefined, watching: boolean) {
  const read = useCallback(() => readWhere(current), [current]);
  const [where, setWhere] = useState<Where>();
  useEffect(() => {
    if (!watching) return;
    const update = () =>
      setWhere((shown) => {
        const now = read();
        return shown && sameWhere(shown, now) ? shown : now;
      });
    update();
    const timer = setInterval(update, rereadEveryMs);
    return () => clearInterval(timer);
  }, [read, watching]);
  return { where, read };
}

function sameWhere(a: Where, b: Where): boolean {
  return (
    a.app === b.app && a.location === b.location && a.pageTitle === b.pageTitle
  );
}

/**
 * Where, as the panel labels it: the App's name and its Location, such as
 * `Worker · /jobs/42`.
 */
export function whereLabel({ app, location }: Where): string {
  return `${findApp(app)?.label ?? app} · ${location}`;
}
