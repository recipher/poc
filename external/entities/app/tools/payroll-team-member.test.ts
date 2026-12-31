// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import {
  others,
  payrollManagerOf,
  teamMemberOf,
  twoPayrollTeams,
} from "../test/payroll-team-members.ts";
import { entitiesTool, noSuch } from "../test/tools.ts";

// A Payroll team's member asks the Assistant, or an External agent, and gets
// what Entities' pages would show them: all of what their team operates now,
// and nothing else (ADR 0127).

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|mia", name: "Mia", email: "mia@example.com" },
  memoryPublisher(),
);

function onToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
}
onToday();
const world = await twoPayrollTeams(db, owner, data, "LU");
const { own, internal, archived, rival, adrift } = world;
beforeEach(onToday);
afterEach(async () => {
  vi.useRealTimers();
  await world.giveTo(own.id, world.ours);
});

const as = { grants: teamMemberOf(world.ours) };
const visibleOnly =
  "This covers only the Legal Entities the User can see, which may not be every Legal Entity.";

interface Listed {
  note?: string;
  total: number;
  [field: string]: unknown;
}

const legalEntities = entitiesTool<Listed>(db, "find_legal_entities");
const legalEntity = entitiesTool<Listed>(db, "get_legal_entity");
const payDates = entitiesTool<Listed>(db, "find_pay_dates");
const workers = entitiesTool<Listed>(db, "find_paid_workers");

describe("find_legal_entities, as a Payroll team member", () => {
  it("finds and counts only what their team operates, with no link to an Account they can't open", async () => {
    const found = await legalEntities.result({}, as);

    expect(found).toMatchObject({
      note: visibleOnly,
      total: 2,
      legalEntities: [
        {
          id: own.id,
          account: { id: own.accountId, name: `Account ${own.accountId}` },
        },
        { id: internal.id, account: null },
      ],
    });
    expect(JSON.stringify(found)).not.toContain('"link":"/account');
    expect(JSON.stringify(found)).not.toMatch(others);
    expect(await legalEntities.result({ archived: true }, as)).toMatchObject({
      total: 1,
      legalEntities: [{ id: archived.id }],
    });
  });

  it("never passes the Internal ones, or an Account's, for all there are", async () => {
    for (const [account, id] of [
      ["internal", internal.id],
      [own.accountId, own.id],
    ] as const) {
      expect(await legalEntities.result({ account }, as)).toMatchObject({
        note: visibleOnly,
        total: 1,
        legalEntities: [{ id }],
      });
    }
    expect(await legalEntities.run({ account: rival.accountId }, as)).toEqual(
      noSuch("Account"),
    );
  });

  it("finds what either role allows, for a Payroll manager too", async () => {
    const found = await legalEntities.result(
      {},
      { grants: { ...as.grants, ...payrollManagerOf(rival.accountId) } },
    );
    expect(found.total).toBe(3);
  });
});

describe("the other Tools, as a Payroll team member", () => {
  it("get what their team operates whole", async () => {
    expect(await legalEntity.result({ id: own.id }, as)).toMatchObject({
      id: own.id,
      payGroups: { total: 1, items: [{ id: own.payGroupId }] },
    });
    for (const by of [{ legalEntity: own.id }, { payGroup: own.payGroupId }]) {
      expect(await payDates.result(by, as)).toMatchObject({
        total: 1,
        payDates: [{ payGroup: { id: own.payGroupId } }],
      });
      expect(await workers.result(by, as)).toMatchObject({
        total: 1,
        workers: [{ id: own.worker }],
      });
    }
  });

  it("get nothing of another team's, or of one with no team", async () => {
    for (const { id, payGroupId } of [rival, adrift]) {
      expect(await legalEntity.run({ id }, as)).toEqual(noSuch("Legal Entity"));
      for (const { run } of [payDates, workers]) {
        expect(await run({ legalEntity: id }, as)).toEqual(
          noSuch("Legal Entity"),
        );
        expect(await run({ payGroup: payGroupId }, as)).toEqual(
          noSuch("Pay group"),
        );
      }
    }
  });

  it("follow a Legal Entity to its new team", async () => {
    await world.giveTo(own.id, world.theirs);

    expect(await legalEntity.run({ id: own.id }, as)).toEqual(
      noSuch("Legal Entity"),
    );
    expect(
      await legalEntity.result(
        { id: own.id },
        { grants: teamMemberOf(world.theirs) },
      ),
    ).toMatchObject({ id: own.id });
  });
});
