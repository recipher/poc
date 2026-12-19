import { toolsAs } from "@poc/tools/testing";

import type { TimeData } from "../data/workers.server.ts";
import { slug } from "../lib/slug.ts";
import { timeToolContext } from "../tools/context.server.ts";
import { timeTools } from "../tools/index.ts";
import { contextOf, type RenderOptions } from "./render.tsx";

/**
 * Time's Tools as the User `options` describes (`contextOf`: their email,
 * their grants, an Administrator's unless given, today, and Time's data),
 * handed what the endpoints would hand them for that request.
 */
export function timeToolsAs(data: TimeData, options: RenderOptions = {}) {
  const context = timeToolContext(contextOf(data, options));
  return toolsAs({ slug, tools: timeTools, asker: context.asker, context });
}
