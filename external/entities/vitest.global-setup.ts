import { mock } from "node:test";

import { databaseSetup } from "@poc/db/testing";

import { databaseSeededAt } from "./app/test/seeded-at.ts";
import { entities } from "./db/local.ts";

export default databaseSetup({
  ...entities,
  // `vi`'s clock can't be used here: global setup runs outside the tests.
  seed: async (db) => {
    mock.timers.enable({ apis: ["Date"], now: databaseSeededAt });
    try {
      await entities.seed(db);
    } finally {
      mock.timers.reset();
    }
  },
});
