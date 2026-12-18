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
import { createWorkerData } from "../data/workers.server.ts";
import { workerTools } from "../tools/index.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

/**
 * Worker's Tools as `user` with `grants` (an Administrator's, unless
 * given), reading `db` as the endpoints would for them.
 */
export function workerToolsAs(
  db: Kysely<DB>,
  {
    user = alice,
    grants = administratorGrants(),
  }: { user?: User; grants?: Grants } = {},
) {
  const asker = fakeAsker(grants);
  return toolsAs({
    slug: "worker",
    tools: workerTools,
    asker,
    context: {
      workers: createWorkerData(db, user, memoryPublisher(), fakeWriter()),
      asker,
    },
  });
}
