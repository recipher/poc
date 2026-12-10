import { frameStep, isolationStep, proxySteps } from "@poc/frame/next.server";

import { auth } from "./app/lib/auth.server";
import { frame } from "./app/frame";

/**
 * Every request to the Inbox, before Next routes it, as Access's proxy
 * (ADR 0008): Maintenance first (ADR 0048), then Isolation (ADR 0006),
 * then sign-in, required on every page, which hands the root layout the
 * User in a request header, then framing. It runs for every path, unknown
 * ones included.
 */
export const proxy = proxySteps(
  auth.maintenanceStep,
  isolationStep(),
  auth.step,
  frameStep(frame),
);

export const config = {
  // Not Next's own assets: they're never framed or bridged, and need no
  // sign-in.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
