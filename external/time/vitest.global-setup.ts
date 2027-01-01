import { databaseSetup } from "@poc/db/testing";

import { time } from "./db/local.ts";
import { localCopies } from "./db/seed.ts";

/**
 * The day Carry-overs went live in every test database. The migration says
 * the day it ran, which is the day of the test run: once that was past the
 * Leave years the tests end, none of them closed.
 */
const goLive = "2026-12-01";

// The Copies alone: each test writes the Types, Policies and Time off it
// needs, and `db/seed-records.test.ts` seeds Time's own records itself.
export default databaseSetup({
  ...time,
  seed: async (db) => {
    await localCopies(db);
    await db.updateTable("carryOverGoLive").set({ goLive }).execute();
  },
});
