// @vitest-environment node
// A Transfer that moves while it's being read is read as before or after, and
// never with one's status beside the other's History.
import { testDb } from "@poc/db/testing";
import type { KyselyPlugin } from "kysely";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { end } from "../test/checked.ts";
import {
  counterparty,
  filesDataOf,
  oliver,
  ownGrants,
  person,
  sent,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";

const db = await testDb<DB>();
const storage = await testStorage();

/** Files' database, where `then` happens as soon as a status is read. */
function onceRead(then: () => Promise<unknown>) {
  let done = false;
  const plugin: KyselyPlugin = {
    transformQuery: ({ node }) => node,
    transformResult: async ({ result }) => {
      if (!done && result.rows.some((row) => row.status === "checking")) {
        done = true;
        await then();
      }
      return result;
    },
  };
  return { db: db.withPlugin(plugin), happened: () => done };
}

it("reads our staff's page of one as it was at one moment", async () => {
  const id = await sent(filesDataOf(db, storage));
  const read = onceRead(() =>
    end(db, storage, id, "THREATS_FOUND", "payslip.pdf"),
  );

  const transfer = await filesDataOf(read.db, storage).readTransfer(id);

  expect(read.happened()).toBe(true);
  expect(transfer).toMatchObject({
    status: "checking",
    files: [{ refusal: null }],
    changes: [{ kind: "added" }],
  });
});

it("reads a Counterparty's list as it was at one moment", async () => {
  const as = { user: person("Oliver"), grants: ownGrants("Oliver Bennett") };
  const id = await sent(filesDataOf(db, storage, as), {
    recipient: {
      from: counterparty("Oliver Bennett"),
      legalEntityId: oliver.legalEntityId,
    },
  });
  const read = onceRead(() =>
    end(db, storage, id, "THREATS_FOUND", "payslip.pdf"),
  );

  const { transfers } = await filesDataOf(
    read.db,
    storage,
    as,
  ).listOwnTransfers("in");

  expect(read.happened()).toBe(true);
  expect(transfers).toMatchObject([
    { id, status: "checking", moves: [], files: [{ refusal: null }] },
  ]);
});
