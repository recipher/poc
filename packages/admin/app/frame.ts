import type { FrameOptions } from "@poc/frame/next.server";

/** This App's slug in the Shell, and its own entry in the navigation. */
export const slug = "admin";

/** How Admin is framed: at `/admin/*` in the Shell. */
export const frame: FrameOptions = { slug };
