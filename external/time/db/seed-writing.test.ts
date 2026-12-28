// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Kysely, Transaction } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { seedingInOne } from "./seed-writing.ts";
import type { DB } from "./types.ts";

// What a part of the seed leaves in the outbox while Time is in use: the
// Events other writes commit there meanwhile, and none of its own.

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

/** The ids of the Events in the outbox, as `db` sees it. */
const outboxIds = async (db: Kysely<DB>) =>
  (await db.selectFrom("outbox").select("id").execute()).map(({ id }) => id);

/** Adds a Type in `trx`, leaving its Event in the outbox. */
async function addType(trx: Transaction<DB>) {
  const type = await createPoliciesData(trx, SYSTEM, announcesNothing).addType({
    name: `Leave ${newId()}`,
    family: "leave",
  });
  if (!type.ok) throw new Error("The Type was refused");
}

/** Commits an Event to an empty outbox on another connection: its id. */
const committedElsewhere = () =>
  app.transaction().execute(async (trx) => {
    await addType(trx);
    const [id] = await outboxIds(trx);
    return id!;
  });

const always = () => Promise.resolve(true);

afterEach(async () => {
  await owner.deleteFrom("outbox").execute();
});

describe.each([
  {
    how: "in a transaction of its own",
    seeding: (write: (trx: Transaction<DB>) => Promise<void>) =>
      seedingInOne(owner, always, write),
  },
  {
    how: "joining the migrator's",
    seeding: (write: (trx: Transaction<DB>) => Promise<void>) =>
      owner.transaction().execute((trx) => seedingInOne(trx, always, write)),
  },
])("a part of the seed, $how", ({ seeding }) => {
  it("keeps an Event another write commits while it's writing, and deletes its own", async () => {
    let meanwhile: string | undefined;

    await seeding(async (trx) => {
      await addType(trx);
      expect(await outboxIds(trx)).toHaveLength(1);
      meanwhile = await committedElsewhere();
      await addType(trx);
    });

    expect(await outboxIds(owner)).toEqual([meanwhile]);
  });

  it("keeps an Event that was waiting before it", async () => {
    const waiting = await committedElsewhere();

    await seeding(addType);

    expect(await outboxIds(owner)).toEqual([waiting]);
  });
});
