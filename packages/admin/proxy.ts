import { frameStep, proxySteps } from "@poc/frame/next.server";

import { frame } from "./app/frame";

/**
 * Every request to Admin, before Next routes it (ADR 0008): loaded at the
 * top level, Admin shows itself inside the Shell; framed, it lets only the
 * Shell and its own Bridge frame it. It runs for every path, unknown ones
 * included, so Admin needs no catch-all route.
 */
export const proxy = proxySteps(frameStep(frame));

export const config = {
  // Not Next's own assets: they're never framed or bridged, as Vite serves
  // the other Apps' before their middleware.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
