// @vitest-environment node
import { createDb } from "@poc/db";
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

// One Country's template stands for them all, as in `seed.test.ts`.
vi.mock(
  import("../app/lib/country-templates/index.ts"),
  async (importOriginal) => {
    const original = await importOriginal();
    return { ...original, countryTemplates: [original.templateFor("NZ")!] };
  },
);

const owner = await testDb<DB>({ owner: true });

/**
 * The links `TimeMigrator` gets when deployed, pointed at this file's
 * copy: `TimeCluster` (the master user, here the owner) and `TimeDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("time", database);
  process.env.SST_RESOURCE_TimeCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_TimeDatabase = JSON.stringify({
    ...appConnection("time", database),
    ssl: false,
  });
});

// Each test may run every migration and the seed, more than the suite's
// default timeout allows on a busy machine.
describe("Time's migrator", { timeout: 30_000 }, () => {
  it("migrates Time's database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: "2026123720_let_yearly_additions_change",
    });
  });

  it("sets time_app's password, so the server can connect as it", async () => {
    await handler();

    const app = createDb<DB>(
      JSON.parse(process.env.SST_RESOURCE_TimeDatabase!),
    );
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe("time_app");
    } finally {
      await app.destroy();
    }
  });

  it("leaves production, which it doesn't seed, only the migrations' Default Policy", async () => {
    await handler();

    expect(await owner.selectFrom("types").selectAll().execute()).toEqual([]);
    expect(
      await owner
        .selectFrom("policies")
        .select(["country", "accountId"])
        .execute(),
    ).toEqual([{ country: null, accountId: null }]);
    expect(await owner.selectFrom("timeOff").selectAll().execute()).toEqual([]);
  });

  it("publishes what's in the outbox once it's seeded, and keeps it there, and succeeds, when it can't", async () => {
    await owner
      .insertInto("outbox")
      .values({
        id: "01KH00000000000000000000EM",
        source: "poc.time",
        detailType: "Type added",
        detail: JSON.stringify({ id: "01KH00000000000000000000EM" }),
      })
      .execute();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    // Ecuador's and Uruguay's templates aren't among those here, so the leave
    // in calendar days that goes by them is left out.
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});

    process.env.SEED = "true";
    try {
      // No Bus is linked here, so publishing fails.
      await handler();
    } finally {
      delete process.env.SEED;
    }

    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("publish"),
      expect.anything(),
    );
    logged.mockRestore();
    expect(warned.mock.calls).toEqual([
      [expect.stringContaining("Andrés Paredes's leave in calendar days")],
      [expect.stringContaining("Valentina Rodríguez's leave in calendar days")],
    ]);
    warned.mockRestore();
    // The seed's own records, whose Events it never sends: nine Types,
    // six for leave for an Occasion, five for leave in a Rolling period, and
    // the one New Zealand's template adds, Bereavement leave.
    expect(await owner.selectFrom("types").select("id").execute()).toHaveLength(
      21,
    );
    expect(
      await owner.selectFrom("outbox").select("detailType").execute(),
    ).toEqual([{ detailType: "Type added" }]);
  });
});
