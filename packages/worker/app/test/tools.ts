import type { User } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import {
  administratorGrants,
  fakeAsker,
  fakeWriter,
  type Grants,
} from "@poc/fga/testing";
import { alice, toolsAs } from "@poc/tools/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createWorkerData } from "../data/workers.server.ts";
import { workerTools } from "../tools/index.ts";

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
