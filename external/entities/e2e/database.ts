// Makes the suite's database afresh, migrated and seeded, then Archives one
// seeded Account's Copy through `receive`: run by the global setup, under
// `tsx`, since it imports the vendored `@poc/db`.
//
//   tsx e2e/database.ts

import { isDeepStrictEqual } from "node:util";

import { createDb } from "@poc/db";
import { appConnection, recreateDatabase, up } from "@poc/db/local";
import {
  accountDetailTypes,
  accountSource,
  type EntitiesEvent,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";

import { receive } from "../app/data/receive.server.ts";
import { entities } from "../db/local.ts";
import type { DB } from "../db/types.ts";
import {
  archivedAccount,
  e2eConnection,
  e2eDatabase,
  users,
} from "./config.ts";

const connection = { ...appConnection(entities.app, e2eDatabase), ssl: false };
if (!isDeepStrictEqual(connection, e2eConnection)) {
  throw new Error(
    "e2e/config.ts's e2eConnection differs from @poc/db's appConnection",
  );
}

// Brings the local container up, then drops `entities_e2e` (closing a
// reused server's connections), creates, migrates and seeds it.
await up();
await recreateDatabase(entities, e2eDatabase);

// Archives Cobalt Facilities' Copy as Account's Event would, by passing a
// hand-made `Account archived` through `receive`, so every run starts with
// one Archived Account. Nothing about Events goes further in this suite.
const db = createDb<DB>(connection);
try {
  const by = { id: "alice", name: users.alice.name, email: users.alice.email };
  await receive(
    db,
    {
      source: accountSource,
      detailType: accountDetailTypes.archived,
      detail: {
        id: "01KH0000000000000000000EE1",
        by,
        account: {
          id: archivedAccount.id,
          name: archivedAccount.name,
          ownerEmail: "saranilsson@recipher.co.uk",
          country: "DE",
          plan: "Team",
          status: "Trial",
          customerSince: "2026-11-18",
          seats: 10,
          archived: true,
          version: 2,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    },
    // An Account's Event changes no member, so none of these is used.
    { publisher: memoryPublisher<EntitiesEvent>(), ownDomains: [] },
  );
} finally {
  await db.destroy();
}
