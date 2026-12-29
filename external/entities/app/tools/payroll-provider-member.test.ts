// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import {
  memberOf,
  secrets,
  twoPayrollProviders,
} from "../test/payroll-provider-members.ts";
import { entitiesTool, noSuch } from "../test/tools.ts";
import { workerFixtures } from "../test/workers.ts";

// A Payroll provider's member asks the Assistant, or an External agent, and
// gets only what Entities' pages would show them (ADR 0110).

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

function onToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
}
onToday();
const world = await twoPayrollProviders(db, owner, data, "LU");
beforeEach(onToday);
afterEach(() => {
  vi.useRealTimers();
});

const as = { grants: memberOf(world.ours) };

interface Listed {
  note?: string;
  total: number;
  [field: string]: unknown;
}

function expectNoSecrets(result: unknown) {
  const said = JSON.stringify(result);
  expect(said).not.toMatch(secrets);
  for (const id of [
    world.rival,
    world.rivals,
    world.rivalMonthly,
    world.elsewhere,
    world.elsewhereMonthly,
    world.ada,
  ]) {
    expect(said).not.toContain(id);
  }
}

describe("find_legal_entities, as a Payroll provider's member", () => {
  const { run, result: find } = entitiesTool<Listed>(db, "find_legal_entities");

  it("finds and counts only the Legal Entities their provider runs, or runs a Pay group of, with no link to an Account they can't open", async () => {
    const found = await find({}, as);

    expect(found).toMatchObject({
      note: "This covers only the Legal Entities the User can see, which may not be every Legal Entity.",
      total: 2,
      legalEntities: [
        {
          id: world.own,
          account: { id: world.account, name: `Account ${world.account}` },
        },
        { id: world.partly },
      ],
    });
    expect(JSON.stringify(found)).not.toContain("/account/accounts/");
    expectNoSecrets(found);
  });

  it("finds none of the others by name or registration number", async () => {
    for (const query of [world.elsewhereName, `R${world.elsewhere}`]) {
      expect(await find({ query }, as)).toMatchObject({ total: 0 });
    }
  });

  it("refuses an Account's and the Internal ones, which they see only part of", async () => {
    expect(await run({ account: world.account }, as)).toEqual(
      noSuch("Account"),
    );
    expect(await run({ account: "internal" }, as)).toMatchObject({
      refusal: { reason: "refused" },
    });
  });

  it("links an Account they're a Payroll manager of too", async () => {
    const grants: Grants = {
      ...as.grants,
      [`account:${world.account}`]: [
        "can_view",
        "can_view_legal_entities",
        "can_view_paid_workers",
      ],
    };

    const { legalEntities } = (await find({}, { grants })) as unknown as {
      legalEntities: { id: string; account: { link?: string } }[];
    };

    expect(legalEntities.map(({ id, account }) => [id, account.link])).toEqual([
      [world.own, `/account/accounts/${world.account}/legal-entities`],
      [world.partly, undefined],
    ]);
  });
});

describe("get_legal_entity, as a Payroll provider's member", () => {
  const { run, result: get } = entitiesTool(db, "get_legal_entity");

  it("returns only the Pay groups their provider runs, counting no other", async () => {
    const own = await get({ id: world.own }, as);
    expect(own).toMatchObject({
      payGroups: {
        total: 1,
        archivedTotal: 1,
        items: [{ id: world.monthly }, { id: world.old, archived: true }],
      },
    });
    expect(JSON.stringify(own)).not.toContain("/account/accounts/");
    expectNoSecrets(own);

    const partly = await get({ id: world.partly }, as);
    expect(partly).toMatchObject({
      payGroups: {
        total: 1,
        archivedTotal: 0,
        items: [{ id: world.ourMonthly }],
      },
    });
    expectNoSecrets(partly);
  });

  it("refuses one their provider runs none of as it would one that doesn't exist", async () => {
    expect(await run({ id: world.elsewhere }, as)).toEqual(
      noSuch("Legal Entity"),
    );
  });
});

describe("find_pay_dates, as a Payroll provider's member", () => {
  const { run, result: find } = entitiesTool<Listed>(db, "find_pay_dates");

  it("lists the Live Pay dates of the Pay groups their provider runs, never a Draft's, and says they may not be every one", async () => {
    const found = await find({ legalEntity: world.own }, as);

    expect(found.note).toContain(
      "This covers only the Pay groups the User can see",
    );
    expect(
      (
        found.payDates as {
          cycle?: { name: string };
          payGroup: { id: string };
        }[]
      ).map(({ cycle, payGroup }) => [cycle?.name ?? "Regular", payGroup.id]),
    ).toEqual(
      expect.arrayContaining([
        ["Regular", world.monthly],
        ["Bonus", world.monthly],
        ["Retention", world.monthly],
      ]),
    );
    expect(found.total).toBe(3);
    expectNoSecrets(found);
    expect(await find({ legalEntity: world.partly }, as)).toMatchObject({
      total: 1,
      payDates: [{ payGroup: { id: world.ourMonthly } }],
    });
    expect(await find({ payGroup: world.monthly }, as)).toMatchObject({
      total: 3,
    });
  });

  it("refuses another provider's Pay groups and Legal Entity, and any Account, as it would ones that don't exist", async () => {
    for (const payGroup of [
      world.rivals,
      world.rivalMonthly,
      world.elsewhereMonthly,
    ]) {
      expect(await run({ payGroup }, as)).toEqual(noSuch("Pay group"));
    }
    expect(await run({ legalEntity: world.elsewhere }, as)).toEqual(
      noSuch("Legal Entity"),
    );
    expect(await run({ account: world.account }, as)).toEqual(
      noSuch("Account"),
    );
  });
});

describe("find_paid_workers, as a Payroll provider's member", () => {
  const { run, result: find } = entitiesTool<Listed>(db, "find_paid_workers");

  it("refuses the Workers of what their provider runs, giving no name or count, whether or not it pays any", async () => {
    for (const [input, what] of [
      [{ legalEntity: world.own }, "Legal Entity"],
      [{ payGroup: world.monthly }, "Pay group"],
      [{ legalEntity: world.partly }, "Legal Entity"],
      [{ payGroup: world.ourMonthly }, "Pay group"],
    ] as const) {
      expect(await run(input, as)).toEqual({
        status: 200,
        refusal: {
          reason: "refused",
          message: `The User can see this ${what} as a member of its Payroll provider, but may not see its Workers or how many it pays.`,
        },
      });
    }
  });

  it("refuses the rest as it would ones that don't exist", async () => {
    expect(await run({ payGroup: world.rivals }, as)).toEqual(
      noSuch("Pay group"),
    );
    expect(await run({ legalEntity: world.elsewhere }, as)).toEqual(
      noSuch("Legal Entity"),
    );
    expect(await run({ account: world.account }, as)).toEqual(
      noSuch("Account"),
    );
  });

  it("finds only their own Accounts' Workers for one whose Employer of record it is too", async () => {
    const { addWorker } = workerFixtures(db, owner);
    await addWorker("Grace Hopper", {
      payGroupId: world.elsewhereMonthly,
      accountId: world.account,
    });
    await addWorker("Alan Turing", { payGroupId: world.elsewhereMonthly });
    const grants: Grants = {
      ...memberOf(world.rival),
      [`account:${world.account}`]: [
        "can_view",
        "can_view_legal_entities",
        "can_view_paid_workers",
      ],
    };

    expect(
      await find({ payGroup: world.elsewhereMonthly }, { grants }),
    ).toMatchObject({ total: 1, workers: [{ name: "Grace Hopper" }] });
  });
});

it("no Tool answers about a Payroll provider itself, so none tells its Overseas basis or its History", async () => {
  for (const id of [world.ours, world.rival]) {
    for (const [tool, input] of [
      ["get_legal_entity", { id }],
      ["find_pay_dates", { payGroup: id }],
      ["find_pay_dates", { legalEntity: id }],
      ["find_pay_dates", { account: id }],
      ["find_paid_workers", { payGroup: id }],
      ["find_paid_workers", { legalEntity: id }],
      ["find_paid_workers", { account: id }],
      ["find_legal_entities", { account: id }],
    ] as const) {
      expect(await entitiesTool(db, tool).run(input, as)).toMatchObject({
        refusal: { reason: "not_found" },
      });
    }
  }
  const { result: find } = entitiesTool(db, "find_legal_entities");
  expect(await find({ query: "Secret reference" }, as)).toMatchObject({
    total: 0,
  });
});

it("a provider that loses a Pay group loses its Pay dates at once", async () => {
  const { run } = entitiesTool(db, "find_pay_dates");
  expect(await run({ payGroup: world.ourMonthly }, as)).toHaveProperty(
    "result",
  );

  await owner
    .updateTable("payGroups")
    .set({ payrollProviderId: null })
    .where("id", "=", world.ourMonthly)
    .execute();

  expect(await run({ payGroup: world.ourMonthly }, as)).toEqual(
    noSuch("Pay group"),
  );
  expect(await run({ legalEntity: world.partly }, as)).toEqual(
    noSuch("Legal Entity"),
  );
});
