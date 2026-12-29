import { appSlugs } from "@poc/chrome/apps";
import type { FrameOptions } from "@poc/frame/next.server";

import { slug } from "./app";
import { auth } from "./lib/auth.server";

export const frame: FrameOptions = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};
