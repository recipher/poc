import { memoryPublisher } from "@poc/events/server";
import { type CheckClient, fgaAsker, platform } from "@poc/fga";
import { fakeAsker, fakeWriter } from "@poc/fga/testing";
import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Assignments change the Copy and Workers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

/** `searchWorkers` of every Worker, as an Administrator sees them. */
const searchAll = (
  query: string,
  options: Omit<Parameters<typeof data.searchWorkers>[1], "visible"> = {},
) => data.searchWorkers(query, { visible: "all", ...options });

/** The Workers on the page `searchAll` shows. */
const listed = async (...args: Parameters<typeof searchAll>) =>
  (await searchAll(...args)).workers;

const accountNamed = (name: string) =>
  accounts.find((account) => account.name === name)!;
const acme = accountNamed("Acme Construction");
const brightside = accountNamed("Brightside Homes");
const cobalt = accountNamed("Cobalt Facilities");
const dunmore = accountNamed("Dunmore Estates");
const evergreen = accountNamed("Evergreen Maintenance");
const fairway = accountNamed("Fairway Lettings");
const harbour = accountNamed("Harbour Property Group");

const workerNamed = (name: string) =>
  seeded.find((worker) => worker.name === name)!;

/** Archives an Account in Worker's Copy, as Account's Event would. */
const archiveInCopy = (id: string) =>
  owner
    .updateTable("accountCopies")
    .set({ archived: true, version: 2 })
    .where("id", "=", id)
    .execute();

const unknownId = "01KH00000000000000000000ZZ";

const mia: WorkerInput = {
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  region: null,
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
  accountId: null,
};

describe("the Accounts a Worker may be assigned to", () => {
  const administrator = fakeAsker({ [platform]: ["administrator"] });

  it("are, for an Administrator, every Account in the Copy that isn't Archived, by name", async () => {
    await archiveInCopy(fairway.id);

    expect(await data.listAccounts(administrator)).toEqual(
      accounts
        .filter(({ id }) => id !== fairway.id)
        .map(({ id, name }) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
    expect((await data.listAccounts(administrator))[0]).toEqual({
      id: acme.id,
      name: "Acme Construction",
    });
  });

  it("are, for anyone else, those they may add a Worker to that aren't Archived", async () => {
    await archiveInCopy(dunmore.id);
    const owner = fakeAsker({
      [`account:${harbour.id}`]: ["can_view", "can_add_worker"],
      [`account:${brightside.id}`]: ["can_view", "can_add_worker"],
      [`account:${dunmore.id}`]: ["can_view", "can_add_worker"],
      [`account:${cobalt.id}`]: ["can_view"],
    });

    expect(await data.listAccounts(owner)).toEqual([
      { id: brightside.id, name: "Brightside Homes" },
      { id: harbour.id, name: "Harbour Property Group" },
    ]);
  });

  it("come from FGA's ListObjects, cached in Worker's list cache", async () => {
    let answering = true;
    const client: CheckClient = {
      check: async () => ({ allowed: false }),
      batchCheck: async () => ({ result: [] }),
      listObjects: async ({ relation, type }) => {
        if (!answering) throw new Error("FGA is down");
        return {
          objects:
            relation === "can_add_worker" && type === "account"
              ? [`account:${evergreen.id}`]
              : [],
        };
      },
    };
    const asker = () =>
      fgaAsker({ client, email: "lists@example.com", log: () => {} });

    const fetched = await data.listAccounts(asker());
    answering = false;

    expect(fetched).toEqual([
      { id: evergreen.id, name: "Evergreen Maintenance" },
    ]);
    // FGA's silence serves the cached answer.
    expect(await data.listAccounts(asker())).toEqual(fetched);
  });
});

describe("a Worker's Account", () => {
  it("is found with the Worker: its id, name, country and Archived", async () => {
    const sanne = workerNamed("Sanne Visser");

    expect(await data.findWorker(sanne.id)).toMatchObject({
      name: "Sanne Visser",
      accountId: acme.id,
      account: {
        id: acme.id,
        name: "Acme Construction",
        country: "GB",
        archived: false,
      },
    });
  });

  it("is null for a Worker without one", async () => {
    expect(await data.findWorker(workerNamed("Aminata Diop").id)).toMatchObject(
      { accountId: null, account: null },
    );
  });

  it("is null, keeping its id, when the Copy doesn't know the Account", async () => {
    const tendai = workerNamed("Tendai Moyo");
    await owner
      .updateTable("workers")
      .set({ accountId: unknownId })
      .where("id", "=", tendai.id)
      .execute();

    expect(await data.findWorker(tendai.id)).toMatchObject({
      accountId: unknownId,
      account: null,
    });
  });

  it("says when the Account is Archived", async () => {
    await archiveInCopy(fairway.id);
    const fairways = seeded.filter((worker) => worker.accountId === fairway.id);

    expect(await data.findWorker(fairways[0]!.id)).toMatchObject({
      account: { id: fairway.id, name: "Fairway Lettings", archived: true },
    });
  });

  it("is listed with each Worker", async () => {
    const [sanne] = await listed("sanne");

    expect(sanne).toMatchObject({
      account: { id: acme.id, name: "Acme Construction" },
    });
    expect((await listed("aminata"))[0]).toMatchObject({
      account: null,
    });
  });
});

describe("assigning a Worker to an Account", () => {
  it("adds a Worker with an Account in the Copy, or none", async () => {
    const added = await data.addWorker({ ...mia, accountId: harbour.id });

    expect(added).toMatchObject({
      ok: true,
      value: { accountId: harbour.id },
    });
    const { id } = (added as { value: { id: string } }).value;
    expect(await data.findWorker(id)).toMatchObject({
      account: { id: harbour.id, name: "Harbour Property Group" },
    });

    expect(
      await data.addWorker({
        ...mia,
        email: "mia.none@example.com",
        accountId: null,
      }),
    ).toMatchObject({ ok: true, value: { accountId: null } });
  });

  it("refuses to add a Worker with an unknown or Archived Account", async () => {
    await archiveInCopy(cobalt.id);

    for (const accountId of [unknownId, cobalt.id]) {
      expect(
        await data.addWorker({
          ...mia,
          email: "mia.refused@example.com",
          accountId,
        }),
      ).toEqual({ ok: false, failure: "accountUnavailable" });
    }
    expect(await listed("mia novak")).not.toContainEqual(
      expect.objectContaining({ email: "mia.refused@example.com" }),
    );
  });

  it("changes a Worker's Account, and clears it", async () => {
    const { id, ...luka } = workerNamed("Luka Kovačević");
    expect(luka.accountId).toBe(brightside.id);

    expect(
      await data.editWorker(id, {
        ...luka,
        accountId: evergreen.id,
      }),
    ).toMatchObject({ ok: true, value: { accountId: evergreen.id } });
    expect(await data.findWorker(id)).toMatchObject({
      account: { id: evergreen.id },
    });

    expect(
      await data.editWorker(id, { ...luka, accountId: null }),
    ).toMatchObject({ ok: true, value: { accountId: null } });
    expect(await data.findWorker(id)).toMatchObject({ account: null });
  });

  it("refuses to change a Worker to an unknown or Archived Account", async () => {
    const { id, ...lotte } = workerNamed("Lotte Peeters");
    expect(lotte.accountId).toBe(cobalt.id);
    await archiveInCopy(dunmore.id);

    for (const accountId of [unknownId, dunmore.id]) {
      expect(await data.editWorker(id, { ...lotte, accountId })).toEqual({
        ok: false,
        failure: "accountUnavailable",
      });
    }
    expect(await data.findWorker(id)).toMatchObject({
      accountId: lotte.accountId,
    });
  });

  it("keeps a Worker's current Account though it's been Archived", async () => {
    const { id, ...worker } = seeded.find(
      (worker) => worker.accountId === fairway.id,
    )!;
    await archiveInCopy(fairway.id);

    expect(
      await data.editWorker(id, {
        ...worker,
        role: "Foreman",
      }),
    ).toMatchObject({
      ok: true,
      value: { role: "Foreman", accountId: fairway.id },
    });
  });

  it("keeps a Worker's current Account though the Copy doesn't know it", async () => {
    const { id, ...mariana } = workerNamed("Mariana Quispe");
    await owner
      .updateTable("workers")
      .set({ accountId: unknownId })
      .where("id", "=", id)
      .execute();

    expect(
      await data.editWorker(id, {
        ...mariana,
        accountId: unknownId,
        role: "Joiner",
      }),
    ).toMatchObject({ ok: true, value: { accountId: unknownId } });
  });
});
