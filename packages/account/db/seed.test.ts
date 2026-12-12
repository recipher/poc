import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { workers } from "@poc/worker/seed";
import type { Selectable } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";

import { createAccountData } from "../app/data/accounts.server.ts";
import { seed } from "./seed.ts";
import { accounts, seededOwner } from "./seeded-accounts.ts";
import type { Accounts, DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const acme: Selectable<Accounts> = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
  ownerEmail: "priyashah@recipher.co.uk",
  country: "GB",
  region: "GB-ENG",
  plan: "Enterprise",
  status: "Active",
  customerSince: "2020-02-11",
  seats: 120,
  archived: false,
  version: 1,
  createdAt: seededAt,
  createdBy: SYSTEM,
  updatedAt: seededAt,
  updatedBy: SYSTEM,
};

const bob = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const everyone = () =>
  owner.selectFrom("accounts").selectAll().orderBy("id").execute();

const one = (id: string) =>
  owner
    .selectFrom("accounts")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The Events in the outbox, oldest first. */
const outbox = () =>
  owner
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();

/** Every Change in the Account's History, newest first. */
const history = async (id: string) =>
  (await readHistory(owner, { record: "account", id, size: 100 })).changes;

/** The `added` Change by System a fresh seed gives Acme. */
const acmeAdded = {
  id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
  kind: "added",
  version: 1,
  by: SYSTEM,
  at: expect.any(Date),
  before: null,
  after: {
    name: "Acme Construction",
    country: "GB",
    region: "GB-ENG",
    plan: "Enterprise",
    status: "Active",
    ownerEmail: "priyashah@recipher.co.uk",
    customerSince: "2020-02-11",
    seats: 120,
    archived: false,
  },
};

/**
 * Puts Acme back exactly as seeded, its History with it, and empties the
 * outbox.
 */
afterEach(async () => {
  await owner
    .deleteFrom("history")
    .where("recordKind", "=", "account")
    .where("recordId", "=", acme.id)
    .execute();
  await owner.deleteFrom("accounts").where("id", "=", acme.id).execute();
  await runSeed(owner, seed);
  await owner.deleteFrom("outbox").execute();
});

describe("Account's seed", () => {
  it("holds today's Accounts, authored by System at 2026-01-01", async () => {
    const accounts = await everyone();

    expect(accounts).toHaveLength(8);
    expect(accounts[0]).toEqual(acme);
    expect(accounts.at(-1)).toMatchObject({
      id: "01KJRFX500SHZX7MWT5JRFK92V",
      name: "Harbour Property Group",
    });
    for (const account of accounts) {
      expect(account).toMatchObject({
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      });
    }
  });

  it("gives every Account an Owner email at recipher.co.uk", async () => {
    for (const account of await everyone()) {
      expect(account.ownerEmail).toMatch(/^[a-z]+@recipher\.co\.uk$/);
    }
  });

  it("has a seeded Worker own an Account, so one User owns both", async () => {
    const harbour = await one("01KJRFX500SHZX7MWT5JRFK92V");
    const robert = workers.find((worker) => worker.name === "Robert Fugui");

    expect(harbour).toMatchObject({
      name: "Harbour Property Group",
      ownerEmail: "robertfugui@recipher.co.uk",
    });
    expect(robert?.email).toBe(harbour.ownerEmail);
    expect(robert?.accountId).toBe(harbour.id);
  });

  it("has one Owner, Priya Shah, own two Accounts, and every other Owner one", async () => {
    const owners = new Map<string, string[]>();
    for (const { ownerEmail, name } of await everyone()) {
      owners.set(ownerEmail, [...(owners.get(ownerEmail) ?? []), name]);
    }

    expect(owners.get("priyashah@recipher.co.uk")).toEqual([
      "Acme Construction",
      "Granite & Co",
    ]);
    for (const [email, owned] of owners) {
      if (email !== "priyashah@recipher.co.uk") expect(owned).toHaveLength(1);
    }
  });

  it("puts its 8 Accounts in 8 different countries", async () => {
    const accounts = await everyone();

    expect(accounts).toHaveLength(8);
    expect(new Set(accounts.map((account) => account.country)).size).toBe(8);
  });

  it("is empty of Events when freshly seeded", async () => {
    expect(await outbox()).toEqual([]);
  });

  it("leaves every row as it is, and announces nothing, when nothing changed", async () => {
    const before = await everyone();

    await runSeed(owner, seed);

    expect(await everyone()).toEqual(before);
    expect(await outbox()).toEqual([]);
  });

  it("puts a changed seeded row back as a change by System, and announces it", async () => {
    await owner
      .updateTable("accounts")
      .set({
        name: "Acme Demolition",
        seats: 0,
        version: 3,
        createdAt: new Date("2026-02-01T00:00:00Z"),
        createdBy: bob,
        updatedAt: new Date("2026-02-01T00:00:00Z"),
        updatedBy: bob,
      })
      .where("id", "=", acme.id)
      .execute();

    const startedAt = new Date();
    await runSeed(owner, seed);

    const reseeded = await one(acme.id);
    expect(reseeded).toEqual({
      ...acme,
      version: 4,
      updatedAt: expect.any(Date),
    });
    expect(reseeded.updatedAt.getTime()).toBeGreaterThanOrEqual(
      startedAt.getTime() - 1000,
    );
    const events = await outbox();
    expect(events).toEqual([
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: {
          id: expect.any(String),
          by: SYSTEM,
          account: {
            id: acme.id,
            name: "Acme Construction",
            ownerEmail: "priyashah@recipher.co.uk",
            country: "GB",
            region: "GB-ENG",
            plan: "Enterprise",
            status: "Active",
            customerSince: "2020-02-11",
            seats: 120,
            archived: false,
            version: 4,
            updatedAt: reseeded.updatedAt.toISOString(),
            updatedBy: SYSTEM,
          },
          before: { name: "Acme Demolition", seats: 0 },
        },
      },
    ]);
  });

  it("un-Archives an Archived seeded row, and announces it restored", async () => {
    await owner
      .updateTable("accounts")
      .set({ archived: true, version: 2, updatedBy: bob })
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(acme.id)).toEqual({
      ...acme,
      version: 3,
      updatedAt: expect.any(Date),
    });
    expect(await outbox()).toEqual([
      expect.objectContaining({
        detailType: "Account restored",
        detail: expect.objectContaining({
          by: SYSTEM,
          account: expect.objectContaining({ archived: false, version: 3 }),
        }),
      }),
    ]);
  });

  it("announces an Archived row whose fields changed too as changed", async () => {
    await owner
      .updateTable("accounts")
      .set({ archived: true, seats: 1 })
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(acme.id)).toMatchObject({ archived: false, seats: 120 });
    expect((await outbox()).map((event) => event.detailType)).toEqual([
      "Account changed",
    ]);
  });

  it("leaves a row whose only differences are its audit columns alone", async () => {
    const touched = {
      version: 5,
      createdAt: new Date("2026-02-01T00:00:00Z"),
      createdBy: bob,
      updatedAt: new Date("2026-03-01T00:00:00Z"),
      updatedBy: bob,
    };
    await owner
      .updateTable("accounts")
      .set(touched)
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(acme.id)).toEqual({ ...acme, ...touched });
    expect(await outbox()).toEqual([]);
  });

  it("puts back a missing seeded row at version 1, announcing nothing", async () => {
    await owner.deleteFrom("accounts").where("id", "=", acme.id).execute();
    await owner
      .deleteFrom("history")
      .where("recordKind", "=", "account")
      .where("recordId", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(acme.id)).toEqual(acme);
    expect(await outbox()).toEqual([]);
  });

  it("records putting a changed seeded row back as one `edited` Change by System, holding only the fields it put back", async () => {
    await owner
      .updateTable("accounts")
      .set({ name: "Acme Demolition", seats: 0, version: 3 })
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await history(acme.id)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "edited",
        version: 4,
        by: SYSTEM,
        at: expect.any(Date),
        before: { name: "Acme Demolition", seats: 0 },
        after: { name: "Acme Construction", seats: 120 },
      },
      acmeAdded,
    ]);
  });

  it("records putting back a missing seeded row as one `added` Change by System, holding every field", async () => {
    await owner.deleteFrom("accounts").where("id", "=", acme.id).execute();
    await owner
      .deleteFrom("history")
      .where("recordKind", "=", "account")
      .where("recordId", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await history(acme.id)).toEqual([acmeAdded]);
  });

  it("starts every seeded Account's History with one `added` Change by System", async () => {
    const accounts = await everyone();

    expect(accounts).toHaveLength(8);
    for (const { id } of accounts) {
      expect(await history(id), id).toEqual([
        expect.objectContaining({ kind: "added", version: 1, by: SYSTEM }),
      ]);
    }
    expect(await history(acme.id)).toEqual([acmeAdded]);
  });

  it("records un-Archiving an Archived seeded row as one `restored` Change by System", async () => {
    await owner
      .updateTable("accounts")
      .set({ archived: true, version: 2 })
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await history(acme.id)).toEqual([
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: SYSTEM,
        before: { archived: true },
        after: { archived: false },
      }),
      acmeAdded,
    ]);
  });

  it("records no Change for a reseed that changes nothing", async () => {
    await owner
      .updateTable("accounts")
      .set({ version: 5, updatedBy: bob })
      .where("id", "=", acme.id)
      .execute();
    const changes = () =>
      owner.selectFrom("history").selectAll().orderBy("id").execute();
    const before = await changes();

    await runSeed(owner, seed);

    expect(await changes()).toEqual(before);
    expect(await history(acme.id)).toEqual([acmeAdded]);
  });

  it("records no Change for a reseed that fails", async () => {
    await owner
      .updateTable("accounts")
      .set({ name: "Acme Demolition", version: 3 })
      .where("id", "=", acme.id)
      .execute();

    await expect(
      runSeed(owner, async (trx) => {
        await seed(trx);
        throw new Error("The seed failed");
      }),
    ).rejects.toThrow("The seed failed");

    expect(await history(acme.id)).toEqual([acmeAdded]);
    expect(await one(acme.id)).toMatchObject({
      name: "Acme Demolition",
      version: 3,
    });
  });
});

describe("Account's seeded Notes", () => {
  const data = createAccountData(
    owner,
    SYSTEM,
    memoryPublisher(),
    fakeWriter(),
  );
  const notesOn = async (id: string) =>
    (await data.listNotes(id, { size: 100 })).notes;

  it("gives every Account a few Notes, by its Owner, newest first", async () => {
    for (const { id, ownerEmail } of await everyone()) {
      const notes = await notesOn(id);
      expect(notes.length, id).toBeGreaterThanOrEqual(2);
      for (const note of notes) {
        expect(note.by.email).toBe(ownerEmail);
        expect(note.by.name).toMatch(/^[A-Z][a-z]+(-[A-Z][a-z]+)? [A-Z]/);
        expect(note.text.trim()).toBe(note.text);
      }
    }
    expect((await notesOn(acme.id)).map((note) => note.at)).toEqual(
      [...(await notesOn(acme.id))]
        .map((note) => note.at)
        .sort((a, b) => b.getTime() - a.getTime()),
    );
  });

  it("adds them once: a reseed adds no more, and leaves one added since alone", async () => {
    const before = await notesOn(acme.id);
    await data.addNote(acme.id, { text: "Since the seed." });

    await runSeed(owner, seed);

    expect(await notesOn(acme.id)).toEqual([
      expect.objectContaining({ text: "Since the seed." }),
      ...before,
    ]);
  });

  it("knows every seeded Owner by name, and no one else", () => {
    expect(seededOwner("priyashah@recipher.co.uk")).toEqual({
      id: "seed|priyashah",
      name: "Priya Shah",
      email: "priyashah@recipher.co.uk",
    });
    expect(() => seededOwner("nobody@recipher.co.uk")).toThrow(
      /nobody@recipher.co.uk/,
    );
  });

  it("announces nothing for them", async () => {
    await runSeed(owner, seed);

    expect(await outbox()).toEqual([]);
  });
});

describe("Account's seeded members", () => {
  const data = createAccountData(
    owner,
    SYSTEM,
    memoryPublisher(),
    fakeWriter(),
  );

  /** Puts Acme's members back as seeded. */
  afterEach(async () => {
    await owner
      .deleteFrom("accountMembers")
      .where("accountId", "=", acme.id)
      .execute();
    await runSeed(owner, seed);
    await owner.deleteFrom("outbox").execute();
  });

  it("gives Acme a Payroll manager and a Workforce manager, on its Owner's domain", async () => {
    expect(await data.listMembers(acme.id)).toEqual([
      { email: "paulagrant@recipher.co.uk", roles: ["payroll_manager"] },
      { email: "wendycole@recipher.co.uk", roles: ["workforce_manager"] },
    ]);
  });

  it("gives no other Account a member", async () => {
    for (const { id } of await everyone()) {
      if (id !== acme.id) expect(await data.listMembers(id), id).toEqual([]);
    }
  });

  it("adds them once: a reseed announces nothing, and leaves a change made since alone", async () => {
    await data.changeMemberRoles(acme.id, {
      email: "paulagrant@recipher.co.uk",
      roles: ["payroll_manager", "workforce_manager"],
    });
    await data.removeMember(acme.id, "wendycole@recipher.co.uk");
    await owner.deleteFrom("outbox").execute();

    await runSeed(owner, seed);

    expect(await data.listMembers(acme.id)).toEqual([
      {
        email: "paulagrant@recipher.co.uk",
        roles: ["payroll_manager", "workforce_manager"],
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("puts back a missing seeded member, announcing nothing", async () => {
    await owner
      .deleteFrom("accountMembers")
      .where("accountId", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(await data.listMembers(acme.id)).toHaveLength(2);
    expect(await outbox()).toEqual([]);
  });
});

describe("Account's seeded Copy of Workers", () => {
  const copies = () =>
    owner.selectFrom("workerCopies").selectAll().orderBy("id").execute();

  const sanne = {
    id: "01KE5Q8600QHD3G5NVDNREMKPT",
    name: "Sanne Visser",
    role: "Site supervisor",
    status: "Active",
    country: "NL",
    accountId: acme.id,
    archived: false,
    version: 1,
  };

  /** Puts Sanne back exactly as seeded. */
  afterEach(async () => {
    await owner.deleteFrom("workerCopies").where("id", "=", sanne.id).execute();
    await owner.insertInto("workerCopies").values(sanne).execute();
  });

  it("holds every Worker Worker seeds, at version 1", async () => {
    const seeded = await copies();

    expect(seeded).toHaveLength(workers.length);
    expect(seeded).toContainEqual(sanne);
    expect(seeded).toEqual(
      workers
        .map(({ id, name, role, status, country, accountId }) => ({
          id,
          name,
          role,
          status,
          country,
          accountId,
          archived: false,
          version: 1,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  });

  it("never rolls back a Worker that Events have moved on", async () => {
    const moved = {
      ...sanne,
      name: "Sanne de Vries",
      accountId: null,
      archived: true,
      version: 4,
    };
    await owner
      .updateTable("workerCopies")
      .set(moved)
      .where("id", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await copies()).toContainEqual(moved);
  });

  it("puts back a seeded Worker missing from the Copy", async () => {
    const before = await copies();
    await owner.deleteFrom("workerCopies").where("id", "=", sanne.id).execute();

    await runSeed(owner, seed);

    expect(await copies()).toEqual(before);
  });
});

describe("Account's seeded Copy of Legal Entities", () => {
  const copies = () =>
    owner
      .selectFrom("legalEntityCopies")
      .selectAll()
      .orderBy("legalName")
      .execute();

  const nameOf = (accountId: string) =>
    accounts.find((account) => account.id === accountId)?.name;

  it("holds 10, each belonging to a seeded Account, at version 1 and none Archived", async () => {
    const seeded = await copies();

    expect(seeded).toHaveLength(10);
    for (const copy of seeded) {
      expect(nameOf(copy.accountId)).toBeDefined();
      expect(copy).toMatchObject({ archived: false, version: 1 });
      expect(copy.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    }
  });

  it("gives Acme 3, Harbour 2, Cobalt none and every other Account 1", async () => {
    const counts: Record<string, number> = {};
    for (const { accountId } of await copies()) {
      const name = nameOf(accountId)!;
      counts[name] = (counts[name] ?? 0) + 1;
    }

    expect(counts).toEqual({
      "Acme Construction": 3,
      "Brightside Homes": 1,
      "Dunmore Estates": 1,
      "Evergreen Maintenance": 1,
      "Fairway Lettings": 1,
      "Granite & Co": 1,
      "Harbour Property Group": 2,
    });
  });

  it("puts most in their Account's Country, Acme's third in IE and one of Harbour's in PT", async () => {
    const elsewhere = (await copies())
      .filter(
        ({ accountId, country }) =>
          accounts.find((account) => account.id === accountId)?.country !==
          country,
      )
      .map(({ accountId, country }) => [nameOf(accountId), country]);

    expect(elsewhere.sort()).toEqual([
      ["Acme Construction", "IE"],
      ["Harbour Property Group", "PT"],
    ]);
  });

  it("includes one without a registration number, one number in two Countries, and one stored as SC 123456", async () => {
    const seeded = await copies();
    const numbers = seeded.map((copy) => copy.registrationNumber);

    expect(numbers.filter((number) => number === null)).toHaveLength(1);
    expect(numbers).toContain("SC 123456");
    const shared = seeded.filter(
      (copy, _, all) =>
        copy.registrationNumber !== null &&
        all.some(
          (other) =>
            other.id !== copy.id &&
            other.registrationNumber === copy.registrationNumber,
        ),
    );
    expect(new Set(shared.map((copy) => copy.country)).size).toBe(2);
  });

  it("never rolls back a Legal Entity that Events have moved on", async () => {
    const [first] = await copies();
    const moved = {
      ...first,
      legalName: "Renamed Ltd",
      archived: true,
      version: 4,
    };
    await owner
      .updateTable("legalEntityCopies")
      .set(moved)
      .where("id", "=", first.id)
      .execute();

    await runSeed(owner, seed);

    expect(await copies()).toContainEqual(moved);
  });
});
