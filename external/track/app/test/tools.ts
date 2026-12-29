import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { slug } from "../lib/slug.ts";
import { trackTools } from "../tools/index.ts";
import { trackDataOf } from "./data.ts";

export interface ToolsAs {
  grants?: Grants;
  unavailable?: boolean;
}

export const withTrack = (grants: Grants): Grants => ({
  ...grants,
  "app:track": ["can_view", "can_use_tools"],
});

export function trackToolsAs(
  db: Kysely<DB>,
  { grants = administratorGrants(), unavailable }: ToolsAs = {},
) {
  const asker = fakeAsker(grants, { unavailable });
  return toolsAs({
    slug,
    tools: trackTools,
    asker,
    context: { track: trackDataOf(db, { asker }), asker },
  });
}

export function trackTool<Result>(db: Kysely<DB>, name: string) {
  const run = (input: Record<string, unknown>, as?: ToolsAs) =>
    trackToolsAs(db, as).run(name, input);
  async function result(input: Record<string, unknown> = {}, as?: ToolsAs) {
    const ran = await run(input, as);
    if (!("result" in ran)) throw new Error(JSON.stringify(ran));
    return { ...(ran.result as Result), bytes: ran.bytes };
  }
  return { run, result };
}
