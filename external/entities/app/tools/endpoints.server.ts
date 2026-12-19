import { toolEndpoints } from "@poc/tools/react-router.server";

import { auth } from "../lib/auth.server";
import { slug } from "../lib/pages.ts";
import { entitiesToolContext } from "./context.server.ts";
import { entitiesTools } from "./index.ts";

/**
 * Entities' two tool endpoints (`@poc/tools`' README): its Tools listed at
 * `/tools` and run at `/tools/<name>`, for the credential alone (ADR 0091).
 * The root's middleware wraps its Maintenance, sign-in and App gate with
 * these.
 */
export const tools = toolEndpoints({
  slug,
  tools: entitiesTools,
  checkCredential: auth.checkCredential,
  context: entitiesToolContext,
});
