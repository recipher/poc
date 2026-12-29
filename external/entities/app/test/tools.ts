import type { User } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { alice, toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import { slug } from "../lib/pages.ts";
import { entitiesTools } from "../tools/index.ts";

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

export type ToolsAs = Parameters<typeof entitiesToolsAs>[1];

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

export const noSuch = (what: string) => ({
  status: 200,
  refusal: {
    reason: "not_found",
    message: `No such ${what} among those the User can see.`,
  },
});
