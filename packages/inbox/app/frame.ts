import { appSlugs } from "@poc/chrome/apps";
import type { FrameOptions } from "@poc/frame/next.server";

import { slug } from "./app";
import { auth } from "./lib/auth.server";

export { slug };

/**
 * How the Inbox is framed: at `/inbox/*` in the Shell, its Bridge finishing
 * an abandoned sign-out at the Shell's sign-out (ADR 0005).
 */
export const frame: FrameOptions = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};
