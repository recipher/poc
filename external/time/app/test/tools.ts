import { toolsAs } from "@poc/tools/testing";

import type { TimeData } from "../data/workers.server.ts";
import { slug } from "../lib/slug.ts";
import { timeToolContext } from "../tools/context.server.ts";
import { timeTools } from "../tools/index.ts";
import { contextOf, type RenderOptions } from "./render.tsx";

export function timeToolsAs(data: TimeData, options: RenderOptions = {}) {
  const context = timeToolContext(contextOf(data, options));
  return toolsAs({ slug, tools: timeTools, asker: context.asker, context });
}
