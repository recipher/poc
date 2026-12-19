import type { User } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { alice, toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import { slug } from "../lib/pages.ts";
import { entitiesTools } from "../tools/index.ts";

/**
 * Entities' Tools as `user` with `grants` (an Administrator's, unless
 * given), reading `db` as the endpoints would for them.
 */
export function entitiesToolsAs(
  db: Kysely<DB>,
  {
    user = alice,
    grants = administratorGrants(),
  }: { user?: User; grants?: Grants } = {},
) {
  const asker = fakeAsker(grants);
  return toolsAs({
    slug,
    tools: entitiesTools,
    asker,
    context: {
      entities: createEntitiesData(db, user, memoryPublisher()),
      asker,
    },
  });
}

/** Who runs a Tool in a test: an Administrator, unless given. */
export type ToolsAs = Parameters<typeof entitiesToolsAs>[1];

/**
 * Entities' Tool `name`, run on `db` as `as` gives (an Administrator,
 * unless given): `run` answers as the endpoint would, and `result` gives
 * what it returned, with its size in bytes, failing the case for any
 * other answer.
 */
export function entitiesTool<Result>(db: Kysely<DB>, name: string) {
  const run = (input: Record<string, unknown>, as?: ToolsAs) =>
    entitiesToolsAs(db, as).run(name, input);
  async function result(input: Record<string, unknown> = {}, as?: ToolsAs) {
    const ran = await run(input, as);
    if (!("result" in ran)) throw new Error(JSON.stringify(ran));
    return { ...(ran.result as Result), bytes: ran.bytes };
  }
  return { run, result };
}

/** What a Tool answers for a `what` that doesn't exist, or the User may not see. */
export const noSuch = (what: string) => ({
  status: 200,
  refusal: {
    reason: "not_found",
    message: `No such ${what} among those the User can see.`,
  },
});
