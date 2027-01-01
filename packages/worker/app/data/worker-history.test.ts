import { accounts } from "@poc/account/seed";
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData, type Worker } from "./workers.server.ts";

// Writes get their own database, so they don't disturb other tests.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createWorkerData(db, alice, memoryPublisher(), fakeWriter());

const mia: WorkerInput = {
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  region: null,
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
  serviceDate: null,
  leavingDate: null,
  accountId: null,
  payGroupId: null,
};

const seededWorker = (name: string) =>
  seeded.find((worker) => worker.name === name)!;

/** The `added` Change by System the seed starts a seeded Worker's History with. */
const seededAdded = expect.objectContaining({
  kind: "added",
  version: 1,
  by: SYSTEM,
  before: null,
});

/** Every Change in the Worker's History, newest first. */
const history = async (id: string) =>
  (await data.listChanges(id, { size: 100 })).changes;

describe("a Worker's History", () => {
  it("records adding a Worker as one `added` Change, by the User, holding every field", async () => {
    const added = await data.addWorker(mia);
    const { id } = (added as { value: { id: string } }).value;

    expect(await history(id)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "added",
        version: 1,
        by: alice,
        at: expect.any(Date),
        before: null,
        after: { ...mia, archived: false },
      },
    ]);
  });

  it("records an edit as one `edited` Change, by the User, holding only the fields it changed", async () => {
    const { id, ...sanne } = seededWorker("Sanne Visser");

    await data.editWorker(id, {
      ...sanne,
      role: "Site manager",
      location: "Amsterdam",
    } as WorkerInput);

    expect(await history(id)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "edited",
        version: 2,
        by: alice,
        at: expect.any(Date),
        before: { role: "Site supervisor", location: "Utrecht" },
        after: { role: "Site manager", location: "Amsterdam" },
      },
      seededAdded,
    ]);
  });

  it("records Archiving and then Restoring, newest first, each by the User at its own version", async () => {
    const { id } = seededWorker("Luka Kovačević");

    await data.archiveWorker(id);
    await data.restoreWorker(id);

    expect(await history(id)).toEqual([
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: alice,
        before: { archived: true },
        after: { archived: false },
      }),
      expect.objectContaining({
        kind: "archived",
        version: 2,
        by: alice,
        before: { archived: false },
        after: { archived: true },
      }),
      seededAdded,
    ]);
  });
});

describe("paging a Worker's History", () => {
  it("pages newest first, showing the last page for one past the end", async () => {
    const added = await data.addWorker({
      ...mia,
      name: "Noor Haddad",
      email: "noor.haddad@example.com",
    });
    const { id, ...noor } = (added as { value: Worker }).value;
    for (const role of ["Decorator", "Plasterer", "Foreman"]) {
      await data.editWorker(id, { ...noor, role } as WorkerInput);
    }

    const versions = async (page: number) => {
      const shown = await data.listChanges(id, { page, size: 3 });
      return {
        page: shown.page,
        pages: shown.pages,
        total: shown.total,
        versions: shown.changes.map(({ version }) => version),
      };
    };
    expect(await versions(1)).toEqual({
      page: 1,
      pages: 2,
      total: 4,
      versions: [4, 3, 2],
    });
    expect(await versions(2)).toEqual({
      page: 2,
      pages: 2,
      total: 4,
      versions: [1],
    });
    expect(await versions(9)).toEqual({
      page: 2,
      pages: 2,
      total: 4,
      versions: [1],
    });
  });

  it("has one empty page for a record with no Changes", async () => {
    // Every Worker has at least its `added` Change, so no Worker's id.
    expect(await data.listChanges("01KH000000000000000000ZZZZ")).toEqual({
      changes: [],
      page: 1,
      pages: 1,
      size: 10,
      total: 0,
      accounts: {},
      payGroups: {},
    });
  });
});

describe("the Accounts a Worker's History mentions", () => {
  const account = (name: string) => accounts.find((a) => a.name === name)!;

  it("gives each one's current name from the Copy, leaving out those it doesn't know", async () => {
    const acme = account("Acme Construction");
    const brightside = account("Brightside Homes");
    // An Account the Copy knew when the Worker joined it, and no longer does.
    const goneId = "01KH00000000000000000000GN";
    await owner
      .insertInto("accountCopies")
      .values({
        id: goneId,
        name: "Gone Ltd",
        country: "FR",
        archived: false,
        version: 1,
      })
      .execute();
    const added = await data.addWorker({
      ...mia,
      name: "Ada Oyelaran",
      email: "ada.oyelaran@example.com",
      accountId: acme.id,
    });
    const { id, ...ada } = (added as { value: Worker }).value;
    await data.editWorker(id, { ...ada, accountId: goneId } as WorkerInput);
    await data.editWorker(id, {
      ...ada,
      accountId: brightside.id,
    } as WorkerInput);
    await owner.deleteFrom("accountCopies").where("id", "=", goneId).execute();
    // Renamed since: the tab shows the name the Copy has now.
    await owner
      .updateTable("accountCopies")
      .set({ name: "Acme Group", archived: true, version: 2 })
      .where("id", "=", acme.id)
      .execute();

    try {
      expect((await data.listChanges(id)).accounts).toEqual({
        [acme.id]: {
          id: acme.id,
          name: "Acme Group",
          country: acme.country,
          archived: true,
        },
        [brightside.id]: {
          id: brightside.id,
          name: brightside.name,
          country: brightside.country,
          archived: false,
        },
      });
    } finally {
      await owner
        .updateTable("accountCopies")
        .set({ name: acme.name, archived: false, version: 1 })
        .where("id", "=", acme.id)
        .execute();
    }
  });

  it("gives none for a History that mentions no Account", async () => {
    const { id } = seededWorker("Aminata Diop");

    expect((await data.findWorker(id))?.accountId).toBeNull();
    expect((await data.listChanges(id)).accounts).toEqual({});
  });
});

describe("writes that leave no Change", () => {
  const unknownAccount = "01KH000000000000000000ZZZZ";

  it("leaves none for an edit that changes nothing", async () => {
    const { id, ...lotte } = seededWorker("Lotte Peeters");

    await data.editWorker(id, lotte as WorkerInput);

    expect(await history(id)).toEqual([seededAdded]);
  });

  it("leaves none to Archive an Archived Worker, or Restore one in use", async () => {
    const { id: archived } = seededWorker("Tendai Moyo");
    const { id: live } = seededWorker("Mariana Quispe");
    await data.archiveWorker(archived);

    await data.archiveWorker(archived);
    await data.restoreWorker(live);

    expect((await history(archived)).map(({ kind }) => kind)).toEqual([
      "archived",
      "added",
    ]);
    expect(await history(live)).toEqual([seededAdded]);
  });

  it("leaves none for an edit refused as `emailTaken` or `accountUnavailable`", async () => {
    const { id, ...valentina } = seededWorker("Valentina Rodríguez");

    expect(
      await data.editWorker(id, {
        ...valentina,
        email: "SANNEVISSER@recipher.co.uk",
      } as WorkerInput),
    ).toEqual({ ok: false, failure: "emailTaken" });
    expect(
      await data.editWorker(id, {
        ...valentina,
        accountId: unknownAccount,
      } as WorkerInput),
    ).toEqual({ ok: false, failure: "accountUnavailable" });

    expect(await history(id)).toEqual([seededAdded]);
  });

  it("leaves none for an add refused as `emailTaken` or `accountUnavailable`", async () => {
    const ezra = { ...mia, name: "Ezra Quill", email: "ezra@example.com" };
    // A refused add leaves no Worker whose History could be read, so this
    // counts every Change.
    const changes = () =>
      owner
        .selectFrom("history")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
    const before = await changes();

    expect(
      await data.addWorker({ ...ezra, email: "SanneVisser@recipher.co.uk" }),
    ).toEqual({ ok: false, failure: "emailTaken" });
    expect(
      await data.addWorker({ ...ezra, accountId: unknownAccount }),
    ).toEqual({ ok: false, failure: "accountUnavailable" });

    expect(await changes()).toEqual(before);
  });

  it("leaves none for a write that rolls back after it's recorded", async () => {
    const { id, ...andres } = seededWorker("Andrés Paredes");
    // Refuses every Event, so the write fails as it adds its Event to the
    // outbox, after its Change.
    await sql`alter table outbox add constraint refuse_all check (false) not valid`.execute(
      owner,
    );
    try {
      await expect(
        data.editWorker(id, { ...andres, role: "Foreman" } as WorkerInput),
      ).rejects.toThrow(/refuse_all/);
    } finally {
      await sql`alter table outbox drop constraint refuse_all`.execute(owner);
    }

    expect(await history(id)).toEqual([seededAdded]);
    expect(await data.findWorker(id)).toMatchObject({ role: andres.role });
  });
});
