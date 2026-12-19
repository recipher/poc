import { toolEndpoints } from "@poc/tools/react-router.server";

import { auth } from "../lib/auth.server";
import { slug } from "../lib/pages.ts";
import { workerToolContext } from "./context.server.ts";
import { workerTools } from "./index.ts";

/**
 * Worker's two tool endpoints (`@poc/tools`' README): its Tools listed at
 * `/tools` and run at `/tools/<name>`, for the credential alone (ADR 0091).
 * The root's middleware wraps its Maintenance, sign-in and App gate with
 * these.
 */
export const tools = toolEndpoints({
  slug,
  tools: workerTools,
  checkCredential: auth.checkCredential,
  context: workerToolContext,
});
