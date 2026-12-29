// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { expect, it } from "vitest";

import type { DB } from "./types.ts";

// vitest.config.ts sets it: without it, a test that commits often takes as
// long as the disk is busy.
it.each([{ owner: false }, { owner: true }])(
  "commits to a test database without waiting for the disk, as %o",
  async (as) => {
    const { rows } = await sql`show synchronous_commit`.execute(
      await testDb<DB>(as),
    );

    expect(rows).toEqual([{ synchronousCommit: "off" }]);
  },
);
