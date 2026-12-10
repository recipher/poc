import { frameStep, isolationStep, proxySteps } from "@poc/frame/next.server";

import { auth } from "./app/lib/auth.server";
import { frame } from "./app/frame";

/**
 * Every request to Access, before Next routes it (ADR 0008), in the order the
 * other Apps' root middleware runs:
 *
 * - Maintenance (ADR 0048), first: while Access, or the whole suite, is
 *   under Maintenance, every request gets 503 and the maintenance page.
 * - Isolation (ADR 0006): in Isolation, nothing may frame any
 *   response, sign-in's included, and a request at any other hostname goes
 *   to Access's own, where sign-in's transaction cookie is. In Shell mode,
 *   and in a production build, it does nothing.
 * - Sign-in, required on every page: at the top level before the Bridge is
 *   served, silently when framed. It hands the root layout and route
 *   handlers the User in a request header, replacing any the browser sent.
 * - Framing: loaded at the top level, Access shows itself inside the Shell;
 *   framed, it lets only the Shell and its own Bridge frame it.
 *
 * It runs for every path, unknown ones included, so Access needs no
 * catch-all route.
 */
export const proxy = proxySteps(
  auth.maintenanceStep,
  isolationStep(),
  auth.step,
  frameStep(frame),
);

export const config = {
  // Not Next's own assets: they're never framed or bridged, as Vite serves
  // the other Apps' before their middleware, and need no sign-in.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
