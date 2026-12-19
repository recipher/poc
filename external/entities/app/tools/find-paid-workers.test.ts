// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Grants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receiveAccount } from "../test/schedules.ts";
import { entitiesToolsAs } from "../test/tools.ts";
import { acme, brightside, workerFixtures } from "../test/workers.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const { addLegalEntity, addPayGroup, addWorker } = workerFixtures(db, owner);

/** A Payroll manager of Acme Construction, who may use Entities' Tools. */
const payrollManager: Grants = {
  "app:entities": ["can_view", "can_use_tools"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

/** Acme Construction's Owner, who may open its Workers in Worker too. */
const accountOwner: Grants = {
  ...payrollManager,
  [`account:${acme}`]: [
    "can_view",
    "can_view_legal_entities",
    "can_view_workers",
  ],
};

interface Found {
  note: string;
  total: number;
  page: number;
  pages: number;
  workers: {
    id: string;
    name: string;
    link?: string;
    payGroup: { id: string; name: string; link: string };
    legalEntity: { id: string; legalName: string; link: string };
    account: { id: string; name: string } | null;
  }[];
}

type As = Parameters<typeof entitiesToolsAs>[1];

const run = (input: Record<string, unknown>, as?: As) =>
  entitiesToolsAs(db, as).run("find_paid_workers", input);

/** `find_paid_workers`' result for `input`, as `as` (an Administrator, unless given). */
async function find(input: Record<string, unknown>, as?: As) {
  const ran = await run(input, as);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Found), bytes: ran.bytes };
}

const names = (found: Found) => found.workers.map(({ name }) => name);

const noSuch = (what: string) => ({
  status: 200,
  refusal: {
    reason: "not_found",
    message: `No such ${what} among those the User can see.`,
  },
});

const paid =
  "These are Workers paid: the Workers in a Pay group. A Worker with no Pay group is missing, so call them Workers paid, never an Account's Workers.";
const everyOne = `${paid} This covers every Worker paid.`;
const thoseSeen = `${paid} This covers only the Workers paid the User can see, which may not be every one.`;

describe("find_paid_workers", () => {
  it("returns the Workers a Pay group pays, by name, with an exact total, each with their Pay group, Legal Entity, Account and ready-made links", async () => {
    const legalEntity = await addLegalEntity(acme);
    const monthly = await addPayGroup(legalEntity, "Monthly");
    const weekly = await addPayGroup(legalEntity, "Weekly");
    const grace = await addWorker("Grace Hopper", { payGroupId: monthly });
    const ada = await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Alan Turing", { payGroupId: weekly });

    const ran = await run({ payGroup: monthly });

    expect(ran).toMatchObject({ status: 200 });
    const of = (id: string, name: string) => ({
      id,
      name,
      link: `/worker/workers/${id}`,
      payGroup: {
        id: monthly,
        name: "Monthly",
        link: `/entities/schedules/${monthly}`,
      },
      legalEntity: {
        id: legalEntity,
        legalName: `Payroll ${legalEntity} Ltd`,
        link: `/entities/entities/${legalEntity}`,
      },
      account: { id: acme, name: "Acme Construction" },
    });
    expect("result" in ran && ran.result).toEqual({
      note: everyOne,
      total: 2,
      page: 1,
      pages: 1,
      workers: [of(ada, "Ada Lovelace"), of(grace, "Grace Hopper")],
    });
  });

  it("returns the Workers a Legal Entity pays, in every one of its Pay groups, an Archived one's too, and an Unallocated Worker with no Account", async () => {
    const legalEntity = await addLegalEntity();
    const monthly = await addPayGroup(legalEntity, "Monthly");
    const old = await addPayGroup(legalEntity, "Old weekly", true);
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", { payGroupId: old, accountId: null });
    await addWorker("Alan Turing", {
      payGroupId: await addPayGroup(await addLegalEntity(), "Monthly"),
    });

    const found = await find({ legalEntity });

    expect(found.total).toBe(2);
    expect(
      found.workers.map(({ name, payGroup, account }) => [
        name,
        payGroup.name,
        account?.name ?? null,
      ]),
    ).toEqual([
      ["Ada Lovelace", "Monthly", "Acme Construction"],
      ["Grace Hopper", "Old weekly", null],
    ]);
  });

  it("returns the Workers of an Account who are paid, whichever Legal Entity pays them, and none with no Pay group or Archived", async () => {
    const account = newId();
    const own = await addPayGroup(await addLegalEntity(account), "Monthly");
    const eor = await addPayGroup(await addLegalEntity(), "EOR monthly");
    await addWorker("Ada Lovelace", { payGroupId: own, accountId: account });
    await addWorker("Grace Hopper", { payGroupId: eor, accountId: account });
    await addWorker("No Pay Group", { payGroupId: null, accountId: account });
    await addWorker("Gone Away", {
      payGroupId: own,
      accountId: account,
      archived: true,
    });
    await addWorker("Alan Turing", { payGroupId: eor });
    await receiveAccount(owner, { id: account, country: "GB", version: 1 });

    const found = await find({ account });

    expect(found.note).toBe(everyOne);
    expect(found.total).toBe(2);
    expect(
      found.workers.map(({ name, payGroup }) => [name, payGroup.name]),
    ).toEqual([
      ["Ada Lovelace", "Monthly"],
      ["Grace Hopper", "EOR monthly"],
    ]);
  });

  it("refuses unless it's given exactly one of an Account, a Legal Entity or a Pay group, and refuses a name for the model to correct", async () => {
    const refused = {
      status: 200,
      refusal: {
        reason: "refused",
        message:
          "Give exactly one of `account`, `legalEntity` or `payGroup`, as an id.",
      },
    };
    expect(await run({})).toEqual(refused);
    expect(await run({ account: acme, legalEntity: newId() })).toEqual(refused);
    expect(await run({ payGroup: "Brightside UK" })).toMatchObject({
      status: 200,
      refusal: { reason: "invalid_input" },
    });
  });

  it("answers the one refusal for an id that's nothing's", async () => {
    expect(await run({ payGroup: newId() })).toEqual(noSuch("Pay group"));
    expect(await run({ legalEntity: newId() })).toEqual(noSuch("Legal Entity"));
    expect(await run({ account: newId() })).toEqual(noSuch("Account"));
    expect(await run({ account: "internal" })).toEqual(noSuch("Account"));
  });

  it("returns 25 Workers a page with the exact total, the last page for one past the end", async () => {
    const payGroup = await addPayGroup(await addLegalEntity(acme), "Monthly");
    for (let n = 0; n < 27; n++) {
      await addWorker(`Worker ${String(n).padStart(2, "0")}`, {
        payGroupId: payGroup,
      });
    }

    const first = await find({ payGroup });
    expect(first).toMatchObject({ total: 27, page: 1, pages: 2 });
    expect(first.workers).toHaveLength(25);
    const last = await find({ payGroup, page: 9 });
    expect(last).toMatchObject({ total: 27, page: 2, pages: 2 });
    expect(names(last)).toEqual(["Worker 25", "Worker 26"]);
  });

  describe("as a Payroll manager of one Account", () => {
    it("returns their Account's Workers paid with no link to a Worker, whom they may not open in Worker, and says it covers only those they can see", async () => {
      const legalEntity = await addLegalEntity(acme);
      const payGroup = await addPayGroup(legalEntity, "Monthly");
      await addWorker("Ada Lovelace", { payGroupId: payGroup });

      const found = await find({ payGroup }, { grants: payrollManager });

      expect(found.note).toBe(thoseSeen);
      expect(found.workers).toHaveLength(1);
      expect(found.workers[0]).not.toHaveProperty("link");
      expect(found.workers[0]).toMatchObject({
        name: "Ada Lovelace",
        payGroup: { link: `/entities/schedules/${payGroup}` },
        legalEntity: { link: `/entities/entities/${legalEntity}` },
      });
    });

    it("links a Worker for the Account's Owner, who may open them in Worker", async () => {
      const payGroup = await addPayGroup(await addLegalEntity(acme), "Monthly");
      const ada = await addWorker("Ada Lovelace", { payGroupId: payGroup });

      const found = await find({ payGroup }, { grants: accountOwner });

      expect(found.workers[0]!.link).toBe(`/worker/workers/${ada}`);
    });

    it("refuses another Account, and its Legal Entity and Pay group, as it would ones that don't exist", async () => {
      const legalEntity = await addLegalEntity(brightside);
      const payGroup = await addPayGroup(legalEntity, "Monthly");
      await addWorker("Grace Hopper", {
        payGroupId: payGroup,
        accountId: brightside,
      });
      const as = { grants: payrollManager };

      expect(await run({ account: brightside }, as)).toEqual(noSuch("Account"));
      expect(await run({ legalEntity }, as)).toEqual(noSuch("Legal Entity"));
      expect(await run({ payGroup }, as)).toEqual(noSuch("Pay group"));
    });

    it("returns only their Account's Workers of their Employer of record, by its Legal Entity or the Pay group they're in, and refuses its other Pay groups", async () => {
      const legalEntity = await addLegalEntity();
      const monthly = await addPayGroup(legalEntity, "Monthly");
      const weekly = await addPayGroup(legalEntity, "Weekly");
      await addWorker("Ada Lovelace", { payGroupId: monthly });
      await addWorker("Grace Hopper", {
        payGroupId: monthly,
        accountId: brightside,
      });
      await addWorker("Alan Turing", {
        payGroupId: weekly,
        accountId: brightside,
      });
      const as = { grants: payrollManager };

      for (const input of [{ legalEntity }, { payGroup: monthly }]) {
        const found = await find(input, as);
        expect(found.note).toBe(thoseSeen);
        expect(found.total).toBe(1);
        expect(names(found)).toEqual(["Ada Lovelace"]);
      }
      expect(await run({ payGroup: weekly }, as)).toEqual(noSuch("Pay group"));
    });

    it("returns, by their Account, its Workers paid by its own Legal Entities and by its Employer of record", async () => {
      const own = await addPayGroup(await addLegalEntity(acme), "Own Zeta");
      const eor = await addPayGroup(await addLegalEntity(), "Eor Zeta");
      const ada = await addWorker("Zeta Ada", { payGroupId: own });
      const grace = await addWorker("Zeta Grace", { payGroupId: eor });
      await addWorker("Zeta Other", { payGroupId: eor, accountId: brightside });

      const found = await find({ account: acme }, { grants: payrollManager });

      expect(found.note).toBe(thoseSeen);
      const ids = (await allPages({ account: acme }, payrollManager)).map(
        ({ id }) => id,
      );
      expect(ids).toContain(ada);
      expect(ids).toContain(grace);
      expect(ids).toHaveLength(found.total);
    });
  });

  it("answers 403 to a User who may not use Entities' Tools", async () => {
    expect(await run({ account: acme }, { grants: {} })).toEqual({
      status: 403,
    });
  });

  it("is under 16 KB for a full page of Workers with long names and 26-character ids", async () => {
    const legalEntity = await addLegalEntity(acme);
    const payGroup = await addPayGroup(
      legalEntity,
      "Zzz".padEnd(80, " Featherstonehaugh"),
    );
    for (let n = 0; n < 26; n++) {
      await addWorker(`Zzz ${n}`.padEnd(80, " Featherstonehaugh"), {
        payGroupId: payGroup,
      });
    }

    const found = await find({ payGroup });

    expect(found.total).toBe(26);
    expect(found.workers).toHaveLength(25);
    for (const worker of found.workers) {
      expect(worker.id).toHaveLength(26);
      expect(worker.name).toHaveLength(80);
    }
    expect(found.bytes).toBeGreaterThan(10 * 1024);
    expect(found.bytes).toBeLessThan(16 * 1024);
  });
});

/** Every page's Workers of `find_paid_workers` for `input`, as `grants`. */
async function allPages(input: Record<string, unknown>, grants: Grants) {
  const first = await find(input, { grants });
  const rest = await Promise.all(
    Array.from({ length: first.pages - 1 }, (_, index) =>
      find({ ...input, page: index + 2 }, { grants }),
    ),
  );
  return [first, ...rest].flatMap(({ workers }) => workers);
}
