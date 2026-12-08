// @vitest-environment node
import { readdir } from "node:fs/promises";
import { migrate, SYSTEM } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { createAccountData } from "../app/data/accounts.server.ts";
import { migrations } from "./migrations/index.ts";
import { accounts as seeded } from "./seeded-accounts.ts";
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

const options = {
  app: "account",
  appPassword: appConnection("account").password,
  migrations,
};

describe("dropping the old owner name", () => {
  it("gives an Account without an Owner email one made from its owner name, then drops the name", async () => {
    const brightside = seeded.find(
      (account) => account.name === "Brightside Homes",
    )!;
    // Back to the expand half, past the History's reason: an Account a
    // deploy behind wrote, with only the old owner name.
    await migrate(owner, { ...options, direction: "down" });
    await migrate(owner, { ...options, direction: "down" });
    await owner
      .updateTable("accounts")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a column the types no longer have
      .set({ owner: "Mei-Ling O'Brien", ownerEmail: null } as any)
      .where("id", "=", brightside.id)
      .execute();

    await migrate(owner, options);

    const data = createAccountData(app, SYSTEM, memoryPublisher());
    expect(await data.findAccount(brightside.id)).toMatchObject({
      ownerEmail: "meilingobrien@recipher.co.uk",
    });
    const columns = await owner.introspection.getTables();
    const accounts = columns.find((table) => table.name === "accounts")!;
    expect(accounts.columns.map((column) => column.name)).not.toContain(
      "owner",
    );
    expect(
      accounts.columns.find((column) => column.name === "owner_email"),
    ).toMatchObject({ isNullable: false });
  });
});

describe("creating the History", () => {
  it("starts each existing Account's History with one Change by System, at its version, holding its fields", async () => {
    const acme = seeded.find(
      (account) => account.name === "Acme Construction",
    )!;
    // Back to before the History, past its reason and dropping the old owner
    // name, with an Account moved on since it was seeded.
    await migrate(owner, { ...options, direction: "down" });
    await migrate(owner, { ...options, direction: "down" });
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
