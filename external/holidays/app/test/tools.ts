import type { User } from "@poc/auth/react-router.server";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server.ts";
import { slug } from "../lib/slug.ts";
import { holidaysTools } from "../tools/index.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

/**
 * Holidays' Tools as `user` with `grants` (an Administrator's, unless
 * given), reading `db` as the endpoints would for them.
 */
export function holidaysToolsAs(
  db: Kysely<DB>,
  {
    user = alice,
    grants = administratorGrants(),
  }: { user?: User; grants?: Grants } = {},
) {
  const asker = fakeAsker(grants);
  return toolsAs({
    slug,
    tools: holidaysTools,
    asker,
    context: { holidays: createHolidaysData(db, user), asker },
  });
}
