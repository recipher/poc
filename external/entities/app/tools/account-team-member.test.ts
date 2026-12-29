// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { Grants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { entitiesTool, noSuch } from "../test/tools.ts";
import { acme, brightside, workerFixtures } from "../test/workers.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const { addLegalEntity, addPayGroup, addWorker } = workerFixtures(db, owner);

const accountTeamMember: Grants = {
  "app:entities": ["can_view", "can_use_tools"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};
const as = { grants: accountTeamMember };

const own = await addLegalEntity(acme);
const ownMonthly = await addPayGroup(own, "Monthly");
const employer = await addLegalEntity();
const employerMonthly = await addPayGroup(employer, "Monthly");
const employerWeekly = await addPayGroup(employer, "Weekly");
await addWorker("Ada Lovelace", { payGroupId: ownMonthly });
await addWorker("Alan Turing", { payGroupId: employerMonthly });
await addWorker("Grace Hopper", {
  payGroupId: employerWeekly,
  accountId: brightside,
});

describe("an Account team member's Tools", () => {
  it("find a covered Account's Legal Entities, its Employer of record included, and no other Account's", async () => {
    const { result: find } = entitiesTool<{ legalEntities: { id: string }[] }>(
      db,
      "find_legal_entities",
    );
    const other = await addLegalEntity(brightside);

    for (const [id, found] of [
      [own, true],
      [employer, true],
      [other, false],
    ] as const) {
      expect((await find({ query: id }, as)).legalEntities).toHaveLength(
        found ? 1 : 0,
      );
    }
  });

  it("give an Employer of record only the Pay groups that pay its Workers", async () => {
    const { result: get } = entitiesTool<{
      payGroups: { items: { id: string }[] };
    }>(db, "get_legal_entity");

    const { payGroups } = await get({ id: employer }, as);

    expect(payGroups.items.map(({ id }) => id)).toEqual([employerMonthly]);
  });

  it("answer for the Pay dates of what they see, and not of another Account", async () => {
    const { run } = entitiesTool(db, "find_pay_dates");

    expect(await run({ account: acme }, as)).toHaveProperty("result");
    expect(await run({ payGroup: employerMonthly }, as)).toHaveProperty(
      "result",
    );
    expect(await run({ account: brightside }, as)).toEqual(noSuch("Account"));
  });

  it.each([
    ["Account", { account: acme }],
    ["Legal Entity", { legalEntity: own }],
    ["Pay group", { payGroup: ownMonthly }],
    ["Legal Entity", { legalEntity: employer }],
    ["Pay group", { payGroup: employerMonthly }],
  ])("refuse the Workers paid, or how many, by %s: %o", async (what, input) => {
    const { run } = entitiesTool(db, "find_paid_workers");

    expect(await run(input, as)).toEqual({
      status: 200,
      refusal: {
        reason: "refused",
        message: `The User can see this ${what}, but may not see its Workers or how many it pays.`,
      },
    });
  });
});
