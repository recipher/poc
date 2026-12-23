import { toolEndpoints } from "@poc/tools/react-router.server";

import { auth } from "../lib/auth.server";
import { slug } from "../lib/slug.ts";
import { trackToolContext } from "./context.server.ts";
import { trackTools } from "./index.ts";

/**
 * Track's two tool endpoints (`@poc/tools`' README): its Tools listed at
 * `/tools` and run at `/tools/<name>`, for the credential alone (ADR 0091).
 * The root's middleware wraps its Maintenance, sign-in and App gate with
 * these.
 */
export const tools = toolEndpoints({
  slug,
  tools: trackTools,
  checkCredential: auth.checkCredential,
  context: trackToolContext,
});
