// @vitest-environment node
import { readdir } from "node:fs/promises";
import { migrate, SYSTEM } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { createAccountData } from "../app/data/accounts.server.ts";
import { migrations } from "./migrations/index.ts";
import { seededAccounts as seeded } from "../test/seeded.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("creating the History", () => {
  it("starts each existing Account's History with one Change by System, at its version, holding its fields", async () => {
    const options = {
      app: "account",
      appPassword: appConnection("account").password,
      migrations,
    };
    const acme = seeded.find(
      (account) => account.name === "Acme Construction",
    )!;
    // Back to before the History, with an Account moved on since it was
    // seeded.
    await migrate(owner, { ...options, direction: "down" });
    await owner
      .updateTable("accounts")
      .set({ archived: true, seats: 150, version: 4 })
      .where("id", "=", acme.id)
      .execute();

    await migrate(owner, options);

    const data = createAccountData(app, SYSTEM, memoryPublisher());
    const { id, ...fields } = acme;
    expect((await data.listChanges(id)).changes).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "started",
        version: 4,
        by: SYSTEM,
        at: expect.any(Date),
        before: null,
        after: { ...fields, seats: 150, archived: true },
      },
    ]);
    for (const account of seeded) {
      const { changes } = await data.listChanges(account.id);
      expect(changes).toEqual([
        expect.objectContaining({
          kind: "started",
          by: SYSTEM,
          version: account.id === id ? 4 : 1,
        }),
      ]);
    }
  });
});
