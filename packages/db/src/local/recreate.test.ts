import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { fixture, type FixtureDatabase } from "../../test/fixture.ts";
import { createDb } from "../create-db.ts";
import { appConnection, ownerConnection } from "./constants.ts";
import { asSuperuser, dropDatabase } from "./provision.ts";
import { recreateDatabase } from "./scripts.ts";

// Not a `<app>_test_` name, which the harness would drop under a running file.
const database = `fixture_recreate_${randomBytes(3).toString("hex")}`;
const db = createDb<FixtureDatabase>(appConnection("fixture", database));

afterAll(async () => {
  await db.destroy();
  await asSuperuser((client) => dropDatabase(client, database));
});

const names = () =>
  db.selectFrom("things").select("name").orderBy("id").execute();

describe("recreateDatabase", () => {
  it("makes a migrated, seeded database the App's role can read", async () => {
    await recreateDatabase(fixture, database);

    expect(await names()).toEqual([
      { name: "Spanner" },
      { name: "50% off_cuts\\" },
    ]);
  });

  it("drains once the seed has committed, given the database's name", async () => {
    const drained: { database: string; names: unknown }[] = [];

    await recreateDatabase(
      {
        ...fixture,
        drain: async (_, name) => {
          drained.push({ database: name, names: await names() });
        },
      },
      database,
    );

    expect(drained).toEqual([
      {
        database,
        names: [{ name: "Spanner" }, { name: "50% off_cuts\\" }],
      },
    ]);
  });

  it("starts again from the seed, though something is connected", async () => {
    const owner = createDb<FixtureDatabase>(
      ownerConnection("fixture", database),
    );
    try {
      await owner
        .insertInto("things")
        .values({
          id: "3",
          name: "Hammer",
          madeOn: "2026-01-01",
          madeAt: "2026-01-01T00:00:00Z",
        })
        .execute();
      await names();

      await recreateDatabase(fixture, database);
    } finally {
      await owner.destroy();
    }

    expect(await names()).toEqual([
      { name: "Spanner" },
      { name: "50% off_cuts\\" },
    ]);
  });
});
