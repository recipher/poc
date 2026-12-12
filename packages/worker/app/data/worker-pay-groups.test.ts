import { accounts } from "@poc/account/seed";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it, onTestFinished } from "vitest";

import { legalEntities, payGroups } from "../../db/seeded-entities.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { payGroupsFor } from "../lib/pay-groups.ts";
import { createWorkerData } from "./workers.server.ts";

// Assigning changes Workers and the Copies, so it gets its own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher();
const data = createWorkerData(db, alice, publisher, fakeWriter());

const acme = accounts.find(({ name }) => name === "Acme Construction")!;

const legalEntityNamed = (legalName: string) =>
  legalEntities.find((each) => each.legalName === legalName)!;
const recipherLtd = legalEntityNamed("Recipher Ltd");

/** The seeded Pay group of the Legal Entity `legalName` called `name`. */
const payGroupOf = (legalName: string, name: string) =>
  payGroups.find(
    (each) =>
      each.legalEntityId === legalEntityNamed(legalName).id &&
      each.name === name,
  )!;
const recipherMonthly = payGroupOf("Recipher Ltd", "Monthly salaried");
const recipherWeekly = payGroupOf("Recipher Ltd", "Weekly hourly");
const recipherBv = payGroupOf("Recipher B.V.", "Monthly");
const acmeMonthly = payGroupOf("Acme Construction Ltd", "Monthly");
const acmeScotland = payGroupOf("Acme Construction (Scotland) Ltd", "Monthly");
const unknownId = "01KH00000000000000000000ZZ";

/**
 * Archives a row of one of Worker's Copies, as Entities' Event would, for
 * the test: it's restored once the test finishes, or when the function it
 * returns is called.
 */
const archiveIn =
  (copy: "payGroupCopies" | "legalEntityCopies") => async (id: string) => {
    const archived = (archived: boolean) =>
      owner.updateTable(copy).set({ archived }).where("id", "=", id).execute();
    await archived(true);
    const restore = () => archived(false).then(() => {});
    onTestFinished(restore);
    return restore;
  };
const archivePayGroup = archiveIn("payGroupCopies");

/**
 * Changes a Legal Entity in Worker's Copy, as Entities' Event would, for the
 * test: it's changed back once the test finishes, or when the function it
 * returns is called.
 */
const changeLegalEntity = async (
  id: string,
  change: { country?: string; accountId?: string | null },
) => {
  const was = await owner
    .selectFrom("legalEntityCopies")
    .select(["country", "accountId"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const set = (values: typeof change) =>
    owner.updateTable("legalEntityCopies").set(values).where("id", "=", id);
  await set(change).execute();
  const undo = () =>
    set(was)
      .execute()
      .then(() => {});
  onTestFinished(undo);
  return undo;
};
const archiveLegalEntity = archiveIn("legalEntityCopies");

let emails = 0;
/** A Worker in GB with no Account, with an email no other has. */
const newWorker = (fields: Partial<WorkerInput> = {}): WorkerInput => ({
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  region: null,
  email: `mia.${++emails}@example.com`,
  startDate: "2026-02-02",
  accountId: null,
  ...fields,
});

/** Adds `input` as an Administrator, returning the new Worker's id. */
const addedByAdministrator = async (input: WorkerInput) => {
  const added = await data.addWorker(input, { administrator: true });
  if (!added.ok) throw new Error(`Not added: ${added.failure}`);
  return added.value.id;
};

describe("assigning a Worker to a Pay group", () => {
  it("lets an Administrator add a Worker in a Pay group, read with its Legal Entity", async () => {
    const id = await addedByAdministrator(
      newWorker({ payGroupId: recipherMonthly.id }),
    );

    const worker = await data.findWorker(id);
    expect(worker).toMatchObject({
      payGroupId: recipherMonthly.id,
      payGroup: {
        id: recipherMonthly.id,
        name: "Monthly salaried",
        archived: false,
        legalEntity: {
          id: recipherLtd.id,
          legalName: "Recipher Ltd",
          country: "GB",
          accountId: null,
          archived: false,
        },
      },
    });
  });

  it("starts a Worker added with no Pay group with none", async () => {
    const id = await addedByAdministrator(newWorker());

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: null,
      payGroup: null,
    });
  });

  it("lets an Administrator put a Worker of an Account in the Account's Legal Entity's Pay group", async () => {
    const id = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: acmeMonthly.id }),
    );

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: acmeMonthly.id,
    });
  });

  it("lets an Administrator put a Worker of an Account in an Internal Legal Entity's Pay group", async () => {
    const id = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherWeekly.id }),
    );

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: recipherWeekly.id,
    });
  });

  it("gives a Worker added by anyone but an Administrator no Pay group, whatever was sent", async () => {
    const added = await data.addWorker(
      newWorker({ payGroupId: recipherMonthly.id }),
    );

    expect(added).toMatchObject({ ok: true, value: { payGroupId: null } });
  });

  describe("refuses as payGroupUnavailable", () => {
    const refused = { ok: false, failure: "payGroupUnavailable" };

    it("a Pay group whose Legal Entity is in another Country", async () => {
      expect(
        await data.addWorker(newWorker({ payGroupId: recipherBv.id }), {
          administrator: true,
        }),
      ).toEqual(refused);
    });

    it("another Account's Legal Entity's Pay group", async () => {
      const brightside = accounts.find(
        ({ name }) => name === "Brightside Homes",
      )!;
      expect(
        await data.addWorker(
          newWorker({ accountId: brightside.id, payGroupId: acmeMonthly.id }),
          { administrator: true },
        ),
      ).toEqual(refused);
    });

    it("an Account's Legal Entity's Pay group, for a Worker with no Account", async () => {
      expect(
        await data.addWorker(newWorker({ payGroupId: acmeMonthly.id }), {
          administrator: true,
        }),
      ).toEqual(refused);
    });

    it("an Archived Pay group", async () => {
      await archivePayGroup(acmeScotland.id);

      expect(
        await data.addWorker(
          newWorker({ accountId: acme.id, payGroupId: acmeScotland.id }),
          { administrator: true },
        ),
      ).toEqual(refused);
    });

    it("a Pay group whose Legal Entity is Archived", async () => {
      const ireland = payGroupOf("Acme Construction Ireland Ltd", "Weekly");
      await archiveLegalEntity(ireland.legalEntityId);

      expect(
        await data.addWorker(
          newWorker({
            country: "IE",
            accountId: acme.id,
            payGroupId: ireland.id,
          }),
          { administrator: true },
        ),
      ).toEqual(refused);
    });

    it("a Pay group the Copy doesn't know", async () => {
      expect(
        await data.addWorker(newWorker({ payGroupId: unknownId }), {
          administrator: true,
        }),
      ).toEqual(refused);
    });
  });
});

describe("changing a Worker's Pay group", () => {
  /** A new Worker of Acme in GB, in `payGroupId`, and its input. */
  const acmeWorker = async (payGroupId: string | null = acmeMonthly.id) => {
    const input = newWorker({ accountId: acme.id, payGroupId });
    return { id: await addedByAdministrator(input), input };
  };

  it("lets an Administrator move a Worker to another Pay group", async () => {
    const { id, input } = await acmeWorker();

    const edited = await data.editWorker(
      id,
      { ...input, payGroupId: recipherMonthly.id },
      { administrator: true },
    );

    expect(edited).toMatchObject({
      ok: true,
      value: { payGroupId: recipherMonthly.id },
    });
    expect(await data.findWorker(id)).toMatchObject({
      payGroup: { name: "Monthly salaried" },
    });
  });

  it("lets an Administrator clear a Worker's Pay group", async () => {
    const { id, input } = await acmeWorker();

    await data.editWorker(
      id,
      { ...input, payGroupId: null },
      { administrator: true },
    );

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: null,
      payGroup: null,
    });
  });

  it("keeps the Pay group of an Administrator's edit that doesn't send one", async () => {
    const { id, input } = await acmeWorker();
    await data.editWorker(
      id,
      { ...input, payGroupId: undefined, role: "Plasterer" },
      { administrator: true },
    );

    expect(await data.findWorker(id)).toMatchObject({
      role: "Plasterer",
      payGroupId: acmeMonthly.id,
    });
  });

  it("refuses to move a Worker to a Pay group that doesn't fit as payGroupUnavailable", async () => {
    const { id, input } = await acmeWorker();

    expect(
      await data.editWorker(
        id,
        { ...input, payGroupId: recipherBv.id },
        { administrator: true },
      ),
    ).toEqual({ ok: false, failure: "payGroupUnavailable" });
    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: acmeMonthly.id,
    });
  });

  it("keeps the Pay group when anyone but an Administrator saves, whatever was sent", async () => {
    const { id, input } = await acmeWorker();

    await data.editWorker(id, {
      ...input,
      role: "Plasterer",
      payGroupId: recipherMonthly.id,
    });
    await data.editWorker(id, { ...input, payGroupId: null });

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: acmeMonthly.id,
    });
  });

  it("leaves an Archived Worker's Pay group as it is", async () => {
    const { id, input } = await acmeWorker();
    await data.archiveWorker(id);

    expect(
      await data.editWorker(
        id,
        { ...input, payGroupId: null },
        { administrator: true },
      ),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: acmeMonthly.id,
    });
  });

  it("records each change as a Change in the Worker's History, its Pay groups named", async () => {
    const { id, input } = await acmeWorker(null);
    await data.editWorker(id, input, { administrator: true });
    await data.editWorker(
      id,
      { ...input, payGroupId: acmeMonthly.id },
      { administrator: true },
    );
    await data.editWorker(
      id,
      { ...input, payGroupId: recipherMonthly.id },
      { administrator: true },
    );

    const { changes, payGroups } = await data.listChanges(id);

    expect(
      changes.map(({ kind, by, before, after }) => ({
        kind,
        by,
        before,
        after,
      })),
    ).toEqual([
      {
        kind: "edited",
        by: alice,
        before: { payGroupId: acmeMonthly.id },
        after: { payGroupId: recipherMonthly.id },
      },
      {
        kind: "edited",
        by: alice,
        before: { payGroupId: null },
        after: { payGroupId: acmeMonthly.id },
      },
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ payGroupId: null }),
      }),
    ]);
    expect(payGroups).toEqual({
      [acmeMonthly.id]: {
        id: acmeMonthly.id,
        name: "Monthly",
        legalEntityId: legalEntityNamed("Acme Construction Ltd").id,
        legalName: "Acme Construction Ltd",
        accountId: legalEntityNamed("Acme Construction Ltd").accountId,
      },
      [recipherMonthly.id]: {
        id: recipherMonthly.id,
        name: "Monthly salaried",
        legalEntityId: recipherLtd.id,
        legalName: "Recipher Ltd",
        accountId: null,
      },
    });
  });

  it("announces each change as `Worker changed`, carrying the Pay group id and its before", async () => {
    const { id, input } = await acmeWorker();
    publisher.published.length = 0;

    await data.editWorker(
      id,
      { ...input, payGroupId: recipherWeekly.id },
      { administrator: true },
    );

    expect(publisher.published).toEqual([
      expect.objectContaining({
        source: "poc.worker",
        detailType: "Worker changed",
        detail: expect.objectContaining({
          worker: expect.objectContaining({
            id,
            payGroupId: recipherWeekly.id,
          }),
          before: { payGroupId: acmeMonthly.id },
        }),
      }),
    ]);
  });
});

describe("the Pay groups an Administrator may choose", () => {
  /** The choices for a Worker in `country` of `accountId`, as labelled. */
  const choicesFor = async (country: string, accountId: string | null) =>
    payGroupsFor(await data.listPayGroups(), { country, accountId }).map(
      ({ id, name, legalEntity }) => [id, `${name}, ${legalEntity.legalName}`],
    );

  it("are, for a Worker of an Account, its Legal Entities' and Internal ones' in the Worker's Country, by Legal Entity then name", async () => {
    expect(await choicesFor("GB", acme.id)).toEqual([
      [
        payGroupOf("Acme Construction Ltd", "Fortnightly site staff").id,
        "Fortnightly site staff, Acme Construction Ltd",
      ],
      [acmeMonthly.id, "Monthly, Acme Construction Ltd"],
      [acmeScotland.id, "Monthly, Acme Construction (Scotland) Ltd"],
      [recipherMonthly.id, "Monthly salaried, Recipher Ltd"],
      [recipherWeekly.id, "Weekly hourly, Recipher Ltd"],
    ]);
  });

  it("are, for a Worker with no Account, only Internal Legal Entities'", async () => {
    expect(await choicesFor("NL", null)).toEqual([
      [recipherBv.id, "Monthly, Recipher B.V."],
    ]);
  });

  it("leave out Archived Pay groups and those of Archived Legal Entities", async () => {
    await archivePayGroup(recipherWeekly.id);
    await archiveLegalEntity(legalEntityNamed("Recipher B.V.").id);

    expect(await choicesFor("GB", null)).toEqual([
      [recipherMonthly.id, "Monthly salaried, Recipher Ltd"],
    ]);
    expect(await choicesFor("NL", null)).toEqual([]);
  });
});

describe("a Misassigned Worker", () => {
  /** A new Worker of Acme in GB, in Acme's Monthly Pay group. */
  const acmeWorker = () =>
    addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: acmeMonthly.id }),
    );

  it("is one whose Pay group is Archived, until it's restored", async () => {
    const id = await acmeWorker();
    const restore = await archivePayGroup(acmeMonthly.id);

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: acmeMonthly.id,
      misassigned: ["payGroupArchived"],
    });

    await restore();
    expect(await data.findWorker(id)).toMatchObject({ misassigned: [] });
  });

  it("is one whose Pay group's Legal Entity is Archived, until it's restored", async () => {
    const id = await acmeWorker();
    const restore = await archiveLegalEntity(acmeMonthly.legalEntityId);

    expect(await data.findWorker(id)).toMatchObject({
      misassigned: ["legalEntityArchived"],
    });

    await restore();
    expect(await data.findWorker(id)).toMatchObject({ misassigned: [] });
  });

  it("is one whose Pay group's Legal Entity is now registered in another Country, until it's back", async () => {
    const id = await acmeWorker();
    const undo = await changeLegalEntity(acmeMonthly.legalEntityId, {
      country: "IE",
    });

    expect(await data.findWorker(id)).toMatchObject({
      misassigned: ["country"],
      payGroup: { legalEntity: { country: "IE" } },
    });

    await undo();
    expect(await data.findWorker(id)).toMatchObject({ misassigned: [] });
  });

  it("is one whose Pay group's Legal Entity now belongs to another Account, until it's back", async () => {
    const id = await acmeWorker();
    const brightside = accounts.find(
      ({ name }) => name === "Brightside Homes",
    )!;
    const undo = await changeLegalEntity(acmeMonthly.legalEntityId, {
      accountId: brightside.id,
    });

    expect(await data.findWorker(id)).toMatchObject({
      misassigned: ["account"],
    });

    await undo();
    expect(await data.findWorker(id)).toMatchObject({ misassigned: [] });
  });

  it("gives every reason that applies", async () => {
    const id = await acmeWorker();
    await archivePayGroup(acmeMonthly.id);
    await archiveLegalEntity(acmeMonthly.legalEntityId);
    await changeLegalEntity(acmeMonthly.legalEntityId, { country: "IE" });

    expect(await data.findWorker(id)).toMatchObject({
      misassigned: ["payGroupArchived", "legalEntityArchived", "country"],
    });
  });

  it("keeps their Pay group when an Administrator edits their other fields", async () => {
    const input = newWorker({ accountId: acme.id, payGroupId: acmeMonthly.id });
    const id = await addedByAdministrator(input);
    await archivePayGroup(acmeMonthly.id);

    const edited = await data.editWorker(
      id,
      { ...input, role: "Site manager" },
      { administrator: true },
    );

    expect(edited).toMatchObject({
      ok: true,
      value: { role: "Site manager", payGroupId: acmeMonthly.id },
    });
    expect(await data.findWorker(id)).toMatchObject({
      misassigned: ["payGroupArchived"],
    });
  });

  it("isn't one whose Pay group the Copy doesn't know yet", async () => {
    const id = await acmeWorker();
    await owner
      .updateTable("workers")
      .set({ payGroupId: unknownId })
      .where("id", "=", id)
      .execute();

    expect(await data.findWorker(id)).toMatchObject({
      payGroupId: unknownId,
      payGroup: null,
      misassigned: [],
    });
  });
});

describe("an EOR worker", () => {
  it("is a Worker with an Account in an Internal Legal Entity's Pay group, employed by it", async () => {
    const id = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherMonthly.id }),
    );

    expect(await data.findWorker(id)).toMatchObject({
      employerOfRecord: { id: recipherLtd.id, legalName: "Recipher Ltd" },
    });
  });

  it("isn't an Unallocated Worker in an Internal Pay group", async () => {
    const id = await addedByAdministrator(
      newWorker({ payGroupId: recipherMonthly.id }),
    );

    expect(await data.findWorker(id)).toMatchObject({
      employerOfRecord: null,
    });
  });

  it("isn't a Worker in their Account's own Legal Entity's Pay group", async () => {
    const id = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: acmeMonthly.id }),
    );

    expect(await data.findWorker(id)).toMatchObject({
      employerOfRecord: null,
    });
  });

  it("isn't a Worker with no Pay group, or one the Copy doesn't know", async () => {
    const none = await addedByAdministrator(newWorker({ accountId: acme.id }));
    const unknown = await addedByAdministrator(
      newWorker({ accountId: acme.id }),
    );
    await owner
      .updateTable("workers")
      .set({ payGroupId: unknownId })
      .where("id", "=", unknown)
      .execute();

    expect(await data.findWorker(none)).toMatchObject({
      employerOfRecord: null,
    });
    expect(await data.findWorker(unknown)).toMatchObject({
      employerOfRecord: null,
    });
  });

  it("moves to another Account keeping their Pay group, with no warning, and to none as Unallocated", async () => {
    const brightside = accounts.find(
      ({ name }) => name === "Brightside Homes",
    )!;
    const input = newWorker({
      accountId: acme.id,
      payGroupId: recipherMonthly.id,
    });
    const id = await addedByAdministrator(input);

    const moved = await data.editWorker(
      id,
      { ...input, accountId: brightside.id },
      { administrator: true },
    );
    expect(moved).toMatchObject({
      ok: true,
      value: { accountId: brightside.id, payGroupId: recipherMonthly.id },
    });
    expect(await data.findWorker(id)).toMatchObject({
      misassigned: [],
      employerOfRecord: { id: recipherLtd.id },
    });

    const unallocated = await data.editWorker(
      id,
      { ...input, accountId: null },
      { administrator: true },
    );
    expect(unallocated).toMatchObject({
      ok: true,
      value: { accountId: null, payGroupId: recipherMonthly.id },
    });
    expect(await data.findWorker(id)).toMatchObject({
      misassigned: [],
      employerOfRecord: null,
    });
  });
  it("records a move to another Account in their History, as any Account change", async () => {
    const brightside = accounts.find(
      ({ name }) => name === "Brightside Homes",
    )!;
    const input = newWorker({
      accountId: acme.id,
      payGroupId: recipherMonthly.id,
    });
    const id = await addedByAdministrator(input);

    await data.editWorker(
      id,
      { ...input, accountId: brightside.id },
      { administrator: true },
    );

    const [moved] = (await data.listChanges(id)).changes;
    expect(moved).toMatchObject({
      kind: "edited",
      version: 2,
      by: alice,
      before: { accountId: acme.id },
      after: { accountId: brightside.id },
    });
  });
});

describe("listing EOR workers", () => {
  /** The ids of the EOR workers `options` list, among `among`. */
  const eorIds = async (
    among: string[],
    options: {
      visible?: string[] | "all";
      archived?: boolean;
      misassigned?: boolean;
    } = {},
  ) => {
    const { workers } = await data.searchWorkers("Mia Novak", {
      visible: "all",
      ...options,
      eor: true,
      size: 1000,
    });
    return workers.map(({ id }) => id).filter((id) => among.includes(id));
  };

  it("lists exactly the Workers who have an Employer of record", async () => {
    const brightside = accounts.find(
      ({ name }) => name === "Brightside Homes",
    )!;
    const among: string[] = [];
    for (const [fields, payGroupId] of [
      [{ accountId: acme.id }, recipherMonthly.id],
      [{ accountId: brightside.id }, recipherWeekly.id],
      [{ accountId: acme.id, country: "NL" }, recipherBv.id],
      [{}, recipherMonthly.id],
      [{ accountId: acme.id }, acmeMonthly.id],
      [{ accountId: acme.id }, acmeScotland.id],
      [{ accountId: acme.id }, unknownId],
      [{ accountId: acme.id }, null],
    ] as const) {
      const id = await addedByAdministrator(newWorker(fields));
      await owner
        .updateTable("workers")
        .set({ payGroupId })
        .where("id", "=", id)
        .execute();
      among.push(id);
    }
    // Archived, or in another Country, they're still paid there.
    await archivePayGroup(recipherWeekly.id);
    await changeLegalEntity(recipherBv.legalEntityId, { country: "BE" });

    const flagged: string[] = [];
    for (const id of among) {
      if ((await data.findWorker(id))!.employerOfRecord) flagged.push(id);
    }
    expect(flagged).toEqual(among.slice(0, 3));
    expect((await eorIds(among)).sort()).toEqual([...flagged].sort());
  });

  it("lists only those visible, only the Archived with archived, and combines with misassigned", async () => {
    const shown = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherMonthly.id }),
    );
    const hidden = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherMonthly.id }),
    );
    const archived = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherMonthly.id }),
    );
    const weekly = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherWeekly.id }),
    );
    await data.archiveWorker(archived);
    await archivePayGroup(recipherWeekly.id);
    const among = [shown, hidden, archived, weekly];

    expect(
      (await eorIds(among, { visible: [shown, archived, weekly] })).sort(),
    ).toEqual([shown, weekly].sort());
    expect(
      await eorIds(among, { visible: [shown, archived], archived: true }),
    ).toEqual([archived]);
    expect(await eorIds(among, { misassigned: true })).toEqual([weekly]);
  });
});

describe("listing Misassigned Workers", () => {
  /** The ids of the Misassigned Workers `options` list, among `among`. */
  const misassignedIds = async (
    among: string[],
    options: { visible?: string[] | "all"; archived?: boolean } = {},
  ) => {
    const { workers } = await data.searchWorkers("Mia Novak", {
      visible: "all",
      ...options,
      misassigned: true,
      size: 1000,
    });
    return workers.map(({ id }) => id).filter((id) => among.includes(id));
  };

  it("lists exactly the Misassigned Workers, for each cause", async () => {
    const recipherLtdWorker = await addedByAdministrator(
      newWorker({ payGroupId: recipherMonthly.id }),
    );
    const acmeLtdWorker = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: acmeMonthly.id }),
    );
    const scotlandWorker = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: acmeScotland.id }),
    );
    const weeklyWorker = await addedByAdministrator(
      newWorker({ payGroupId: recipherWeekly.id }),
    );
    const fine = await addedByAdministrator(
      newWorker({ accountId: acme.id, payGroupId: recipherMonthly.id }),
    );
    const none = await addedByAdministrator(newWorker());
    const unknown = await addedByAdministrator(newWorker());
    await owner
      .updateTable("workers")
      .set({ payGroupId: unknownId })
      .where("id", "=", unknown)
      .execute();
    const among = [
      recipherLtdWorker,
      acmeLtdWorker,
      scotlandWorker,
      weeklyWorker,
      fine,
      none,
      unknown,
    ];
    expect(await misassignedIds(among)).toEqual([]);

    await archivePayGroup(recipherWeekly.id);
    await changeLegalEntity(acmeMonthly.legalEntityId, { country: "IE" });
    await changeLegalEntity(acmeScotland.legalEntityId, {
      accountId: accounts.find(({ name }) => name === "Brightside Homes")!.id,
    });
    expect((await misassignedIds(among)).sort()).toEqual(
      [weeklyWorker, acmeLtdWorker, scotlandWorker].sort(),
    );

    await archiveLegalEntity(recipherLtd.id);
    expect((await misassignedIds(among)).sort()).toEqual(
      [
        weeklyWorker,
        acmeLtdWorker,
        scotlandWorker,
        recipherLtdWorker,
        fine,
      ].sort(),
    );
  });

  it("lists exactly the Workers whose misassigned reasons aren't empty, whatever the cause", async () => {
    const brightside = accounts.find(
      ({ name }) => name === "Brightside Homes",
    )!;
    const orphanPayGroup = "01KH00000000000000000000YY";
    await owner
      .insertInto("payGroupCopies")
      .values({
        id: orphanPayGroup,
        name: "Orphan",
        legalEntityId: unknownId,
        archived: false,
        version: 1,
      })
      .execute();
    onTestFinished(() =>
      owner
        .deleteFrom("payGroupCopies")
        .where("id", "=", orphanPayGroup)
        .execute()
        .then(() => {}),
    );
    // Put in place directly, as no form could for the Pay groups the Copies
    // don't know.
    const among: string[] = [];
    for (const [fields, payGroupId] of [
      [{}, recipherMonthly.id],
      [{}, recipherWeekly.id],
      [{ country: "NL" }, recipherBv.id],
      [{ accountId: acme.id }, recipherMonthly.id],
      [{ accountId: acme.id }, acmeMonthly.id],
      [{ accountId: acme.id }, acmeScotland.id],
      [{ accountId: brightside.id }, recipherWeekly.id],
      [{}, orphanPayGroup],
      [{}, unknownId],
      [{}, null],
    ] as const) {
      const id = await addedByAdministrator(newWorker(fields));
      await owner
        .updateTable("workers")
        .set({ payGroupId })
        .where("id", "=", id)
        .execute();
      among.push(id);
    }
    // Each cause, some together: a Pay group Archived, a Legal Entity
    // Archived, in another Country, and another Account's; and Workers
    // moved where their Pay group no longer fits, as no form would.
    await archivePayGroup(recipherWeekly.id);
    await archiveLegalEntity(recipherBv.legalEntityId);
    await changeLegalEntity(acmeMonthly.legalEntityId, { country: "IE" });
    await changeLegalEntity(acmeScotland.legalEntityId, {
      accountId: brightside.id,
    });
    await owner
      .updateTable("workers")
      .set({ country: "NL" })
      .where("id", "=", among[0]!)
      .execute();
    await owner
      .updateTable("workers")
      .set({ accountId: null })
      .where("id", "=", among[4]!)
      .execute();

    const flagged: string[] = [];
    for (const id of among) {
      if ((await data.findWorker(id))!.misassigned.length > 0) flagged.push(id);
    }
    expect(flagged).toHaveLength(6);
    expect((await misassignedIds(among)).sort()).toEqual(flagged.sort());
  });

  it("lists only those visible, and only the Archived with archived", async () => {
    const shown = await addedByAdministrator(
      newWorker({ payGroupId: recipherWeekly.id }),
    );
    const hidden = await addedByAdministrator(
      newWorker({ payGroupId: recipherWeekly.id }),
    );
    const archived = await addedByAdministrator(
      newWorker({ payGroupId: recipherWeekly.id }),
    );
    await data.archiveWorker(archived);
    await archivePayGroup(recipherWeekly.id);
    const among = [shown, hidden, archived];

    expect(await misassignedIds(among, { visible: [shown, archived] })).toEqual(
      [shown],
    );
    expect(
      await misassignedIds(among, {
        visible: [shown, archived],
        archived: true,
      }),
    ).toEqual([archived]);
  });
});

describe("a Country or Account edit that would break a Worker's Pay group", () => {
  /** A new Worker in GB of `accountId`, in `payGroupId`, and its input. */
  const workerIn = async (payGroupId: string, accountId = acme.id) => {
    const input = newWorker({ accountId, payGroupId });
    return { id: await addedByAdministrator(input), input };
  };
  const mismatch = (
    payGroup: { id: string; name: string },
    legalName: string,
    misfits: ("country" | "account")[],
  ) => ({
    ok: false,
    failure: "payGroupMismatch",
    payGroup: { id: payGroup.id, name: payGroup.name, legalName },
    misfits,
  });

  it("refuses a new Country the Pay group's Legal Entity isn't registered in, naming the Pay group", async () => {
    const { id, input } = await workerIn(acmeMonthly.id);

    expect(await data.editWorker(id, { ...input, country: "IE" })).toEqual(
      mismatch(acmeMonthly, "Acme Construction Ltd", ["country"]),
    );
    expect(await data.findWorker(id)).toMatchObject({ country: "GB" });
  });

  it("refuses another Account, or none, when the Pay group's Legal Entity is the Account's", async () => {
    const brightside = accounts.find(
      ({ name }) => name === "Brightside Homes",
    )!;
    const { id, input } = await workerIn(acmeMonthly.id);
    const refused = mismatch(acmeMonthly, "Acme Construction Ltd", ["account"]);

    expect(
      await data.editWorker(
        id,
        { ...input, accountId: brightside.id },
        { administrator: true },
      ),
    ).toEqual(refused);
    expect(
      await data.editWorker(
        id,
        { ...input, accountId: null },
        { administrator: true },
      ),
    ).toEqual(refused);
    expect(await data.findWorker(id)).toMatchObject({ accountId: acme.id });
  });

  it("refuses a change of both beside both", async () => {
    const { id, input } = await workerIn(acmeMonthly.id);

    expect(
      await data.editWorker(
        id,
        { ...input, country: "NL", accountId: null },
        { administrator: true },
      ),
    ).toEqual(
      mismatch(acmeMonthly, "Acme Construction Ltd", ["country", "account"]),
    );
  });

  it("never refuses an Account change for an Internal Legal Entity's Pay group", async () => {
    const { id, input } = await workerIn(recipherMonthly.id);

    expect(
      await data.editWorker(
        id,
        { ...input, accountId: null },
        { administrator: true },
      ),
    ).toMatchObject({ ok: true, value: { accountId: null } });
  });

  it("lets an Administrator change or clear the Pay group in the same save", async () => {
    const ireland = payGroupOf("Acme Construction Ireland Ltd", "Weekly");
    const moved = await workerIn(acmeMonthly.id);
    const cleared = await workerIn(acmeMonthly.id);

    expect(
      await data.editWorker(
        moved.id,
        { ...moved.input, country: "IE", payGroupId: ireland.id },
        { administrator: true },
      ),
    ).toMatchObject({ ok: true, value: { payGroupId: ireland.id } });
    expect(
      await data.editWorker(
        cleared.id,
        { ...cleared.input, country: "IE", payGroupId: null },
        { administrator: true },
      ),
    ).toMatchObject({ ok: true, value: { payGroupId: null } });
  });

  it("lets a Misassigned Worker be saved with their Country and Account as they are", async () => {
    const { id, input } = await workerIn(acmeMonthly.id);
    await owner
      .updateTable("workers")
      .set({ country: "IE" })
      .where("id", "=", id)
      .execute();

    expect(
      await data.editWorker(id, { ...input, country: "IE", role: "Foreman" }),
    ).toMatchObject({ ok: true, value: { role: "Foreman" } });
  });

  it("refuses a Country change though the Pay group is Archived", async () => {
    const { id, input } = await workerIn(acmeScotland.id);
    await archivePayGroup(acmeScotland.id);

    expect(
      await data.editWorker(id, { ...input, country: "IE" }),
    ).toMatchObject({ ok: false, failure: "payGroupMismatch" });
  });

  it("doesn't refuse while the Copy doesn't know the Pay group", async () => {
    const { id, input } = await workerIn(acmeMonthly.id);
    await owner
      .updateTable("workers")
      .set({ payGroupId: unknownId })
      .where("id", "=", id)
      .execute();

    expect(
      await data.editWorker(id, { ...input, country: "IE" }),
    ).toMatchObject({ ok: true, value: { country: "IE" } });
  });
});
