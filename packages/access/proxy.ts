import { frameStep, isolationStep, proxySteps } from "@poc/frame/next.server";

import { auth } from "./app/lib/auth.server";
import { frame } from "./app/frame";

/**
 * Request pipeline in the same order as the other Apps' root middleware
 * (ADRs 0008, 0048, 0006): maintenance first, then isolation, sign-in, and
 * framing. Runs for every path, so Access needs no catch-all route.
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
