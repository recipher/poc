// @vitest-environment node
import { readdir } from "node:fs/promises";
import { migrate, SYSTEM } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { accountDetail, accountDetailTypes, accountSource } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import { accountTuples } from "../app/data/account-tuples.server.ts";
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

/** Migrates down until `name` is the latest migration applied. */
async function downTo(name: string): Promise<void> {
  for (;;) {
    const { migration } = await migrate(owner, {
      ...options,
      direction: "down",
    });
    if (migration === name || migration === undefined) return;
  }
}

describe("dropping the old owner name", () => {
  it("gives an Account without an Owner email one made from its owner name, then drops the name", async () => {
    const brightside = seeded.find(
      (account) => account.name === "Brightside Homes",
    )!;
    // Back to the expand half: an Account a deploy behind wrote, with only
    // the old owner name.
    await downTo("2026121300_create_account_history");
    await owner
      .updateTable("accounts")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a column the types no longer have
      .set({ owner: "Mei-Ling O'Brien", ownerEmail: null } as any)
      .where("id", "=", brightside.id)
      .execute();

    await migrate(owner, options);

    const data = createAccountData(
      app,
      SYSTEM,
      memoryPublisher(),
      fakeWriter(),
    );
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
    // Back to before the History, with an Account moved on since it was
    // seeded.
    await downTo("2026121200_add_account_owner_email");
    await owner
      .updateTable("accounts")
      .set({ archived: true, seats: 150, version: 4 })
      .where("id", "=", acme.id)
      .execute();
    // As they are now: an earlier test here took them up past the
    // announcement, which bumps each one's version.
    const versions = new Map(
      (
        await owner.selectFrom("accounts").select(["id", "version"]).execute()
      ).map(({ id, version }) => [id, version]),
    );

    await migrate(owner, options);

    const data = createAccountData(
      app,
      SYSTEM,
      memoryPublisher(),
      fakeWriter(),
    );
    // Accounts had no Region when this migration was written.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, region, ...fields } = acme;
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
          version: versions.get(account.id),
        }),
      ]);
    }
  });
});

describe("the tuple backfill", () => {
  it("enqueues every existing Account, Archived ones too, for a drain to write its tuples", async () => {
    const acme = seeded.find(
      (account) => account.name === "Acme Construction",
    )!;
    // Back to before the tuple outbox, with an Account Archived since.
    await downTo("2026121500_add_account_history_reason");
    await owner
      .updateTable("accounts")
      .set({ archived: true })
      .where("id", "=", acme.id)
      .execute();

    await migrate(owner, options);

    const queued = await app
      .selectFrom("tupleOutbox")
      .select("recordId")
      .distinct()
      .orderBy("recordId")
      .execute();
    const everyone = await app
      .selectFrom("accounts")
      .select("id")
      .orderBy("id")
      .execute();
    expect(queued.map((row) => row.recordId)).toEqual(
      everyone.map((row) => row.id),
    );

    const writer = fakeWriter();
    await drainTupleOutbox(app, writer, accountTuples);
    // As they are now: an earlier test here moved one to another Owner.
    const accounts = await app
      .selectFrom("accounts")
      .select(["id", "ownerEmail"])
      .execute();
    expect(accounts).toHaveLength(seeded.length);
    for (const account of accounts) {
      expect(writer.written).toContainEqual({
        user: `user:${account.ownerEmail}`,
        relation: "owner",
        object: `account:${account.id}`,
      });
      expect(writer.written).toContainEqual({
        user: `user:${account.ownerEmail}`,
        relation: "member",
        object: "app:account",
      });
    }
    expect(writer.deleted).toEqual([]);
    expect(await app.selectFrom("tupleOutbox").select("id").execute()).toEqual(
      [],
    );
  });
});

describe("the coverage backfill", () => {
  it("enqueues every existing Account, Archived ones too, for a drain to link to its coverage", async () => {
    const [archived, regionless] = seeded;
    // Back to before the links, with nothing waiting, an Account Archived
    // since it was seeded, and one with no Region.
    await downTo("2026122600_create_account_closures_and_worked_holidays");
    await owner
      .updateTable("accounts")
      .set({ archived: true, country: "GB", region: "GB-SCT" })
      .where("id", "=", archived.id)
      .execute();
    await owner
      .updateTable("accounts")
      .set({ country: "FR", region: null })
      .where("id", "=", regionless.id)
      .execute();
    await owner.deleteFrom("tupleOutbox").execute();

    await migrate(owner, options);

    const writer = fakeWriter();
    await drainTupleOutbox(app, writer, accountTuples);
    const linked = writer.written.filter(
      ({ relation }) => relation === "coverage",
    );
    const codes = (id: string) =>
      linked
        .filter(({ object }) => object === `account:${id}`)
        .map(({ user }) => user)
        .sort();
    expect(codes(archived.id)).toEqual(["coverage:GB", "coverage:GB-SCT"]);
    expect(codes(regionless.id)).toEqual(["coverage:FR"]);
    expect(new Set(linked.map(({ object }) => object)).size).toBe(
      seeded.length,
    );
    expect(writer.deleted).toEqual([]);
  });
});

describe("the backfill of Payroll managers' Files", () => {
  it("has a drain write Files for every existing Payroll manager, an Archived Account's too, and enqueues no other Account", async () => {
    const [acme, brightside, ...others] = seeded;
    await downTo("2026122800_allow_hr_managers");
    // What the App a deploy behind left: members whose tuples it drained
    // with no word of Files.
    await owner
      .insertInto("accountMembers")
      .values([
        {
          accountId: acme.id,
          email: "pam@files.test",
          roles: ["payroll_manager", "workforce_manager"],
        },
        {
          accountId: brightside.id,
          email: "pat@files.test",
          roles: ["payroll_manager"],
        },
        {
          accountId: others[0].id,
          email: "wes@files.test",
          roles: ["workforce_manager"],
        },
        // Removed since, so holding no role.
        { accountId: others[1].id, email: "gone@files.test", roles: [] },
      ])
      .execute();
    await owner
      .updateTable("accounts")
      .set({ archived: true })
      .where("id", "=", brightside.id)
      .execute();
    await owner.deleteFrom("tupleOutbox").execute();

    await migrate(owner, options);

    const queued = await app
      .selectFrom("tupleOutbox")
      .select(["recordId", "before"])
      .execute();
    expect(queued).toHaveLength(2);
    expect(queued).toEqual(
      expect.arrayContaining([
        { recordId: acme.id, before: null },
        { recordId: brightside.id, before: null },
      ]),
    );

    const writer = fakeWriter();
    await drainTupleOutbox(app, writer, accountTuples);
    const onFiles = writer.written.filter(
      ({ object }) => object === "app:files",
    );
    expect(onFiles).toHaveLength(2);
    expect(onFiles).toEqual(
      expect.arrayContaining(
        ["pam@files.test", "pat@files.test"].map((email) => ({
          user: `user:${email}`,
          relation: "payroll_manager",
          object: "app:files",
        })),
      ),
    );
  });
});

describe("announcing every Account's Owner", () => {
  it("bumps each Account's version and announces it changed, by System, with its Owner email", async () => {
    const acme = seeded.find(
      (account) => account.name === "Acme Construction",
    )!;
    // Back to before the announcement, with an Account Archived since it
    // was seeded, and nothing waiting in the outbox.
    await downTo("2026121800_create_list_cache");
    await owner
      .updateTable("accounts")
      .set({ archived: true, version: 4 })
      .where("id", "=", acme.id)
      .execute();
    await owner.deleteFrom("outbox").execute();
    const before = await app
      .selectFrom("accounts")
      .select(["id", "version", "ownerEmail", "updatedAt"])
      .orderBy("id")
      .execute();

    await migrate(owner, options);

    const events = await app
      .selectFrom("outbox")
      .select(["id", "source", "detailType", "detail"])
      .orderBy("id")
      .execute();
    expect(events).toHaveLength(before.length);
    const versions = new Map(
      (
        await app.selectFrom("accounts").select(["id", "version"]).execute()
      ).map(({ id, version }) => [id, version]),
    );
    for (const account of before) {
      const event = events.find(
        (each) =>
          (each.detail as { account: { id: string } }).account.id ===
          account.id,
      )!;
      expect(event).toMatchObject({
        source: accountSource,
        detailType: accountDetailTypes.changed,
      });
      const detail = accountDetail.parse(event.detail);
      expect(detail.id).toBe(event.id);
      expect(detail.by).toEqual(SYSTEM);
      expect(detail.before).toBeUndefined();
      expect(detail.account).toMatchObject({
        ownerEmail: account.ownerEmail,
        version: account.version + 1,
        updatedAt: account.updatedAt.toISOString(),
      });
      expect(versions.get(account.id)).toBe(account.version + 1);
    }
    expect(
      events.find(
        (each) =>
          (each.detail as { account: { id: string } }).account.id === acme.id,
      )?.detail,
    ).toMatchObject({ account: { archived: true, version: 5 } });

    await owner.deleteFrom("outbox").execute();
  });
});
