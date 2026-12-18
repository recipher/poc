import type { User } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import {
  administratorGrants,
  fakeAsker,
  fakeWriter,
  type Grants,
} from "@poc/fga/testing";
import { toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createAccountData } from "../data/accounts.server.ts";
import { accountTools } from "../tools/index.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

/**
 * Account's Tools as `user` with `grants` (an Administrator's, unless
 * given), reading `db` as the endpoints would for them.
 */
export function accountToolsAs(
  db: Kysely<DB>,
  {
    user = alice,
    grants = administratorGrants(),
  }: { user?: User; grants?: Grants } = {},
) {
  const asker = fakeAsker(grants);
  return toolsAs({
    slug: "account",
    tools: accountTools,
    asker,
    context: {
      accounts: createAccountData(db, user, memoryPublisher(), fakeWriter()),
      asker,
    },
  });
}
