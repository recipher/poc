// @vitest-environment node
import { readdir } from "node:fs/promises";
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("the Pay groups backfill", () => {
  const backfill = migrations["2026121005_backfill_pay_groups"]!;
  const alice = { id: "auth0|alice", name: "Alice", email: "a@example.com" };

  /** Adds a Legal Entity with no Pay group, as a server a deploy behind can. */
  async function addWithoutPayGroup(archived = false) {
    const id = newId();
    await owner
      .insertInto("legalEntities")
      .values({
        id,
        legalName: "Leftover Ltd",
        country: "GB",
        registrationNumber: null,
        accountId: null,
        archived,
        createdBy: alice,
        updatedBy: alice,
      })
      .execute();
    return id;
  }

  const payGroupsOf = (legalEntityId: string) =>
    owner
      .selectFrom("payGroups")
      .selectAll()
      .where("legalEntityId", "=", legalEntityId)
      .execute();

  it("gives each Legal Entity without a Pay group, Archived or not, a Monthly one paid on the last day of the period, by System", async () => {
    const leftover = await addWithoutPayGroup();
    const archived = await addWithoutPayGroup(true);

    await backfill.up(owner);

    for (const id of [leftover, archived]) {
      expect(await payGroupsOf(id)).toEqual([
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          name: "Monthly",
          frequency: "monthly",
          periodStart: null,
          ruleKind: "last-day",
          ruleDays: null,
          ruleWeekday: null,
          ruleWeekdayPlacement: null,
          ruleDay: null,
          ruleMonth: null,
          archived: false,
          version: 1,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      ]);
    }
  });

  it("records each one's Added Change by System, record kind pay-group", async () => {
    const leftover = await addWithoutPayGroup();

    await backfill.up(owner);

    const [payGroup] = await payGroupsOf(leftover);
    const { changes } = await readHistory(owner, {
      record: "pay-group",
      id: payGroup!.id,
    });
    expect(changes).toEqual([
      expect.objectContaining({
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "added",
        version: 1,
        by: SYSTEM,
        before: null,
        after: {
          legalEntityId: leftover,
          name: "Monthly",
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "last-day" },
          archived: false,
        },
      }),
    ]);
  });

  it("leaves a Legal Entity that has a Pay group alone", async () => {
    const before = await owner
      .selectFrom("payGroups")
      .selectAll()
      .orderBy("id")
      .execute();
    const changes = await owner
      .selectFrom("history")
      .select("id")
      .orderBy("id")
      .execute();

    await backfill.up(owner);

    expect(
      await owner.selectFrom("payGroups").selectAll().orderBy("id").execute(),
    ).toEqual(before);
    expect(
      await owner.selectFrom("history").select("id").orderBy("id").execute(),
    ).toEqual(changes);
  });
});
