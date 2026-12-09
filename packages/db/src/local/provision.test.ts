import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { asSuperuser, dropDatabase, provision } from "./provision.ts";

// Not a `<app>_test_` name, which the harness would drop under a running file.
const app = `provision_race_${randomBytes(3).toString("hex")}`;

afterAll(async () => {
  await asSuperuser(async (client) => {
    await dropDatabase(client, app);
    await client.query(`drop role if exists ${client.escapeIdentifier(app)}`);
  });
});

describe("provision", () => {
  it("survives runs that provision the same App at once", async () => {
    // Concurrent test runs (two packages, two worktrees) each provision
    // their App: their `alter role`s update the same catalog row.
    await provision(app);

    await expect(
      Promise.all(Array.from({ length: 8 }, () => provision(app))),
    ).resolves.toHaveLength(8);
  });
});
