import type { User } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import { slug } from "../lib/pages.ts";
import { entitiesTools } from "../tools/index.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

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
