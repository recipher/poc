// Track's Tools for tests: run as a User FGA grants `grants`, over a test
// database, as the endpoints would run them for that request.
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { slug } from "../lib/slug.ts";
import { trackTools } from "../tools/index.ts";
import { trackDataOf } from "./data.ts";

/** Who runs Track's Tools in a test: an Administrator, unless given. */
export interface ToolsAs {
  grants?: Grants;
  unavailable?: boolean;
}

/** `grants` with Track's Tools, which whoever may view Track may use. */
export const withTrack = (grants: Grants): Grants => ({
  ...grants,
  "app:track": ["can_view", "can_use_tools"],
});

/**
 * Track's Tools as a User FGA grants `grants` (an Administrator's, who
 * may use Track's Tools, unless given), reading `db` as the endpoints would for
 * them. `unavailable` is FGA not answering.
 */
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

/**
 * Track's Tool `name`, run on `db` as `as` gives (an Administrator,
 * unless given): `run` answers as the endpoint would, and `result` gives
 * what it returned, with its size in bytes, failing the case for any
 * other answer.
 */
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
