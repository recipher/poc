import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { accounts } from "@poc/account/seed";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { workers as seededWorkers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Writes get their own database, so they don't disturb the reads' tests.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, nickname: "Al" };
const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());

/** `searchWorkers` of every Worker, as an Administrator sees them. */
const searchAll = (
  query: string,
  options: Omit<Parameters<typeof data.searchWorkers>[1], "visible"> = {},
) => data.searchWorkers(query, { visible: "all", ...options });

/** The Workers on the page `searchAll` shows. */
const listed = async (...args: Parameters<typeof searchAll>) =>
  (await searchAll(...args)).workers;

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

/** The seeded Workers, as the reads show them: none has a Pay group. */
const seeded = seededWorkers.map((worker) => ({ ...worker, payGroupId: null }));

const sanne = seeded.find((worker) => worker.name === "Sanne Visser")!;
const { id: sanneId, ...sanneInput } = sanne;
const luka = seeded.find((worker) => worker.name === "Luka Kovačević")!;

/**
 * A seeded Worker as `findWorker` shows it: with its Pay group, none, so
 * not Misassigned.
 */
const shown = (worker: (typeof seeded)[number], archived: boolean) => ({
  ...inList(worker, archived),
  payGroup: null,
  misassigned: [],
  employerOfRecord: null,
});

/** A seeded Worker as the list shows it, with its seeded Account. */
const inList = (worker: (typeof seeded)[number], archived: boolean) => {
  const account = accounts.find(({ id }) => id === worker.accountId);
  return {
    ...worker,
    archived,
    account: account
      ? {
          id: account.id,
          name: account.name,
          country: account.country,
          archived: false,
        }
      : null,
  };
};

/** Who created and last changed a Worker, and when: no page shows them. */
const audit = (id: string) =>
  owner
    .selectFrom("workers")
    .select(["createdBy", "updatedBy", "updatedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

describe("adding a Worker", () => {
  it("adds it with a new ULID, by the User, and finds it in the list", async () => {
    const added = await data.addWorker(mia);

    expect(added).toEqual({
      ok: true,
      value: {
        id: expect.stringMatching(/^[0-9A-Z]{26}$/),
        ...mia,
        archived: false,
      },
    });
    const { id } = (added as { value: { id: string } }).value;
    expect(await data.findWorker(id)).toEqual({
      id,
      ...mia,
      archived: false,
      account: null,
      payGroup: null,
      misassigned: [],
      employerOfRecord: null,
    });
    expect(await listed("mia novak")).toEqual([
      { id, ...mia, archived: false, account: null },
    ]);
    expect(await audit(id)).toMatchObject({
      createdBy: alice,
      updatedBy: alice,
    });
  });

  it("refuses an email another Worker has, ignoring case", async () => {
    const twin = {
      ...mia,
      name: "Sanne Again",
      email: "SanneVisser@RECIPHER.co.uk",
    };

    expect(await data.addWorker(twin)).toEqual({
      ok: false,
      failure: "emailTaken",
    });
    expect(await listed("sanne again")).toEqual([]);
  });
});

describe("editing a Worker", () => {
  it("replaces every field, recording the User as its Author", async () => {
    const before = await audit(sanneId);
    const changed = { ...mia, email: "sanne@example.com" };

    expect(await data.editWorker(sanneId, changed)).toEqual({
      ok: true,
      value: { id: sanneId, ...changed, archived: false },
    });
    expect(await data.findWorker(sanneId)).toEqual({
      id: sanneId,
      ...changed,
      archived: false,
      account: null,
      payGroup: null,
      misassigned: [],
      employerOfRecord: null,
    });
    const after = await audit(sanneId);
    expect(after).toMatchObject({ createdBy: SYSTEM, updatedBy: alice });
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("lets a Worker keep its own email in another case", async () => {
    const { id, ...input } = luka;
    const email = luka.email.toUpperCase();

    expect(await data.editWorker(id, { ...input, email })).toEqual({
      ok: true,
      value: { ...luka, email, archived: false },
    });
  });

  it("refuses an email another Worker has, ignoring case", async () => {
    const lotte = seeded.find((worker) => worker.name === "Lotte Peeters")!;
    const { id, ...input } = lotte;
    const before = await audit(id);

    expect(
      await data.editWorker(id, {
        ...input,
        name: "Lotte P",
        email: "LUKAkovacevic@recipher.co.uk",
      }),
    ).toEqual({ ok: false, failure: "emailTaken" });
    expect(await data.findWorker(id)).toEqual(shown(lotte, false));
    expect(await audit(id)).toEqual(before);
  });

  it("writes nothing for an edit that changes nothing", async () => {
    const marta = seeded[5]!;
    const { id, ...unchanged } = marta;
    const before = await audit(id);

    expect(await data.editWorker(id, unchanged)).toEqual({
      ok: true,
      value: { ...marta, archived: false },
    });
    expect(await audit(id)).toEqual(before);
    expect(before.updatedBy).toEqual(SYSTEM);
  });

  it("finds nothing to edit for an unknown id", async () => {
    expect(
      await data.editWorker("01KH00000000000000000000AA", sanneInput),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.editWorker("nope", sanneInput)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("a Worker's Leaving date", () => {
  /** A new Worker, added with `changes`, by id. */
  const added = async (email: string, changes: Partial<WorkerInput> = {}) => {
    const result = await data.addWorker({ ...mia, email, ...changes });
    return (result as { value: { id: string } }).value.id;
  };
  /** The Worker's dates, as `findWorker` reads them. */
  const dates = async (id: string) => {
    const { startDate, leavingDate } = (await data.findWorker(id))!;
    return { startDate, leavingDate };
  };

  it("starts a new Worker with one, or none", async () => {
    const leaving = await added("leaving.1@example.com", {
      leavingDate: "2027-03-31",
    });
    const staying = await added("staying.1@example.com");

    expect(await dates(leaving)).toEqual({
      startDate: "2026-02-02",
      leavingDate: "2027-03-31",
    });
    expect(await dates(staying)).toEqual({
      startDate: "2026-02-02",
      leavingDate: null,
    });
  });

  it("refuses a new Worker leaving before they start, adding nothing", async () => {
    expect(
      await data.addWorker({
        ...mia,
        email: "early.1@example.com",
        leavingDate: "2026-02-01",
      }),
    ).toEqual({ ok: false, failure: "leavingBeforeStart" });
    expect(await listed("mia novak")).not.toContainEqual(
      expect.objectContaining({ email: "early.1@example.com" }),
    );
  });

  it("is set, changed and cleared by an edit, past or future, on or after the Start date", async () => {
    const id = await added("edited.1@example.com");
    const edit = (leavingDate: string | null) =>
      data.editWorker(id, {
        ...mia,
        email: "edited.1@example.com",
        leavingDate,
      });

    for (const leavingDate of ["2026-02-02", "2031-01-01", null]) {
      expect(await edit(leavingDate)).toMatchObject({
        ok: true,
        value: { leavingDate },
      });
      expect(await dates(id)).toEqual({ startDate: "2026-02-02", leavingDate });
    }
  });

  it("is kept by an edit that doesn't send one", async () => {
    const id = await added("kept.1@example.com", { leavingDate: "2027-03-31" });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { leavingDate, ...withoutIt } = mia;

    await data.editWorker(id, {
      ...withoutIt,
      email: "kept.1@example.com",
      role: "Decorator",
    });

    expect(await dates(id)).toEqual({
      startDate: "2026-02-02",
      leavingDate: "2027-03-31",
    });
  });

  it("refuses moving it before the Start date, changing nothing", async () => {
    const id = await added("before.1@example.com");
    const was = await audit(id);

    expect(
      await data.editWorker(id, {
        ...mia,
        email: "before.1@example.com",
        leavingDate: "2026-02-01",
      }),
    ).toEqual({ ok: false, failure: "leavingBeforeStart" });
    expect(await audit(id)).toEqual(was);
  });

  it("refuses moving the Start date past it, as `startAfterLeaving`", async () => {
    const id = await added("after.1@example.com", {
      leavingDate: "2026-06-30",
    });

    expect(
      await data.editWorker(id, {
        ...mia,
        email: "after.1@example.com",
        startDate: "2026-07-01",
        leavingDate: "2026-06-30",
      }),
    ).toEqual({ ok: false, failure: "startAfterLeaving" });
    expect(await dates(id)).toEqual({
      startDate: "2026-02-02",
      leavingDate: "2026-06-30",
    });
  });
});

describe("a Worker's Service date", () => {
  /** A new Worker, started on 2026-02-02, added with `changes`, by id. */
  const added = async (email: string, changes: Partial<WorkerInput> = {}) => {
    const result = await data.addWorker({ ...mia, email, ...changes });
    return (result as { value: { id: string } }).value.id;
  };
  /** What a form from before Service dates sends. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { serviceDate, ...withoutIt } = mia;
  const serviceDateOf = async (id: string) =>
    (await data.findWorker(id))!.serviceDate;

  it("starts a new Worker with one, or none", async () => {
    const served = await added("served.1@example.com", {
      serviceDate: "2021-02-02",
    });
    const unserved = await data.addWorker({
      ...withoutIt,
      email: "unserved.1@example.com",
    });

    expect(await serviceDateOf(served)).toBe("2021-02-02");
    expect(unserved).toMatchObject({ ok: true, value: { serviceDate: null } });
  });

  it("refuses a new Worker's on their Start date, adding nothing", async () => {
    expect(
      await data.addWorker({
        ...mia,
        email: "late.service@example.com",
        serviceDate: "2026-02-02",
      }),
    ).toEqual({ ok: false, failure: "serviceNotBeforeStart" });
    expect(await listed("mia novak")).not.toContainEqual(
      expect.objectContaining({ email: "late.service@example.com" }),
    );
  });

  it("is set, changed and cleared by an edit, and kept by one that doesn't send it", async () => {
    const email = "served.2@example.com";
    const id = await added(email);

    for (const serviceDate of ["2021-02-02", "2026-02-01"]) {
      expect(
        await data.editWorker(id, { ...mia, email, serviceDate }),
      ).toMatchObject({ ok: true, value: { serviceDate } });
      expect(await serviceDateOf(id)).toBe(serviceDate);
    }
    await data.editWorker(id, { ...withoutIt, email, role: "Decorator" });
    expect(await serviceDateOf(id)).toBe("2026-02-01");
    await data.editWorker(id, { ...mia, email, serviceDate: null });
    expect(await serviceDateOf(id)).toBeNull();
  });

  it("refuses moving it to the Start date, changing nothing", async () => {
    const email = "served.3@example.com";
    const id = await added(email, { serviceDate: "2021-02-02" });
    const was = await audit(id);

    expect(
      await data.editWorker(id, { ...mia, email, serviceDate: "2026-02-02" }),
    ).toEqual({ ok: false, failure: "serviceNotBeforeStart" });
    expect(await audit(id)).toEqual(was);
  });

  it("refuses moving the Start date to it, as `startNotAfterService`, even from a form that doesn't send it", async () => {
    const email = "served.4@example.com";
    const id = await added(email, { serviceDate: "2021-02-02" });
    const was = await audit(id);

    for (const sent of [{ ...mia, serviceDate: "2021-02-02" }, withoutIt])
      expect(
        await data.editWorker(id, { ...sent, email, startDate: "2021-02-02" }),
      ).toEqual({ ok: false, failure: "startNotAfterService" });
    expect(await audit(id)).toEqual(was);
  });
});

describe("archiving a Worker", () => {
  const named = (name: string) =>
    seeded.find((worker) => worker.name === name)!;

  it("Archives it, by the User, leaving it out of the list but open by id", async () => {
    const tendai = named("Tendai Moyo");
    const before = await audit(tendai.id);

    expect(await data.archiveWorker(tendai.id)).toEqual({
      ok: true,
      value: { ...tendai, archived: true },
    });
    expect(await data.findWorker(tendai.id)).toEqual(shown(tendai, true));
    expect(await listed("tendai")).toEqual([]);
    const after = await audit(tendai.id);
    expect(after).toMatchObject({ createdBy: SYSTEM, updatedBy: alice });
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("writes nothing to Archive a Worker that's already Archived", async () => {
    const mariana = named("Mariana Quispe");
    await data.archiveWorker(mariana.id);
    const before = await audit(mariana.id);

    expect(await data.archiveWorker(mariana.id)).toEqual({
      ok: true,
      value: { ...mariana, archived: true },
    });
    expect(await audit(mariana.id)).toEqual(before);
  });

  it("finds nothing to Archive for an unknown id", async () => {
    expect(await data.archiveWorker("01KH00000000000000000000AA")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("lists only Archived Workers when asked, still searching", async () => {
    const aminata = named("Aminata Diop");
    await data.archiveWorker(aminata.id);

    const archived = await listed("", { archived: true });
    expect(archived).toContainEqual(inList(aminata, true));
    expect(archived.every((worker) => worker.archived)).toBe(true);
    expect(await listed("DIOP", { archived: true })).toEqual([
      inList(aminata, true),
    ]);
    expect(await listed("visser", { archived: true })).toEqual([]);
  });

  it("refuses to edit an Archived Worker, changing nothing", async () => {
    const inigo = named("Íñigo Fernández");
    await data.archiveWorker(inigo.id);
    const { id, ...input } = inigo;
    const before = await audit(id);

    expect(await data.editWorker(id, { ...input, name: "Íñigo F" })).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await data.findWorker(id)).toEqual(shown(inigo, true));
    expect(await audit(id)).toEqual(before);
  });
});

describe("restoring a Worker", () => {
  const named = (name: string) =>
    seeded.find((worker) => worker.name === name)!;

  it("restores an Archived Worker, by the User, back into the list", async () => {
    const valentina = named("Valentina Rodríguez");
    await data.archiveWorker(valentina.id);
    const before = await audit(valentina.id);

    expect(await data.restoreWorker(valentina.id)).toEqual({
      ok: true,
      value: { ...valentina, archived: false },
    });
    expect(await listed("valentina")).toEqual([inList(valentina, false)]);
    const after = await audit(valentina.id);
    expect(after.updatedBy).toEqual(alice);
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("writes nothing to restore a Worker that isn't Archived", async () => {
    const andres = named("Andrés Paredes");
    const before = await audit(andres.id);

    expect(await data.restoreWorker(andres.id)).toEqual({
      ok: true,
      value: { ...andres, archived: false },
    });
    expect(await audit(andres.id)).toEqual(before);
    expect(before.updatedBy).toEqual(SYSTEM);
  });

  it("finds nothing to restore for an unknown id", async () => {
    expect(await data.restoreWorker("nope")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});
