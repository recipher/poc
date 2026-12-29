// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// Track's Copies of Accounts, Legal Entities and Pay groups, applied in
// `version` order and never deleted, read back as the Pay run they name.

const db = await testDb<DB>();
const track = trackDataOf(db);

/**
 * A Pay run of a Pay group of a Legal Entity of an Account, none of them
 * yet in Track's Copies: its id, and the records it names.
 */
async function payRunReceived() {
  const account = accountRecord({ name: "Acme Construction" });
  const legalEntity = legalEntityRecord({ accountId: account.id });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id });
  const schedule = scheduleRecord({ payGroupId: payGroup.id });
  await receive(db, scheduleEvent(schedule));
  const payRuns = await track.listPayRuns();
  const ids = await Promise.all(
    payRuns.map(async ({ id }) => [id, await track.readPayRun(id)] as const),
  );
  const [id] = ids.find(([, payRun]) => payRun?.scheduleId === schedule.id)!;
  return { id, account, legalEntity, payGroup };
}

describe("Track's Copies", () => {
  it("name a Pay run's Pay group, Legal Entity and Account by their latest version", async () => {
    const { id, account, legalEntity, payGroup } = await payRunReceived();

    await receive(db, accountEvent("Account added", account));
    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    await receive(db, payGroupEvent("Pay group added", payGroup));
    await receive(
      db,
      accountEvent("Account changed", {
        ...account,
        name: "Acme Holdings",
        version: 2,
      }),
    );

    expect(await track.readPayRun(id)).toMatchObject({
      payGroup: { id: payGroup.id, name: "Monthly" },
      legalEntity: { id: legalEntity.id, name: "Acme Payroll Ltd" },
      account: { id: account.id, name: "Acme Holdings" },
    });
  });

  it("ignore an older version arriving late, and a repeat", async () => {
    const { id, account, legalEntity, payGroup } = await payRunReceived();

    await receive(
      db,
      accountEvent("Account changed", {
        ...account,
        name: "Acme Two",
        version: 2,
      }),
    );
    await receive(db, accountEvent("Account added", account));
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        ...legalEntity,
        legalName: "Acme Payroll Two Ltd",
        version: 2,
      }),
    );
    await receive(db, legalEntityEvent("Legal Entity announced", legalEntity));
    await receive(
      db,
      payGroupEvent("Pay group changed", {
        ...payGroup,
        name: "Monthly Two",
        version: 2,
      }),
    );
    await receive(db, payGroupEvent("Pay group added", payGroup));
    await receive(
      db,
      payGroupEvent("Pay group changed", {
        ...payGroup,
        name: "Monthly Repeat",
        version: 2,
      }),
    );

    expect(await track.readPayRun(id)).toMatchObject({
      payGroup: { name: "Monthly Two" },
      legalEntity: { name: "Acme Payroll Two Ltd" },
      account: { name: "Acme Two" },
    });
  });

  it("hold a restored Operations team as open again, from either Event", async () => {
    for (const reopened of [
      "Operations team restored",
      "Operations team changed",
    ] as const) {
      const team = operationsTeamRecord({ name: "UK Payroll" });
      const held = () =>
        db
          .selectFrom("operationsTeamCopies")
          .select(["archived", "version"])
          .where("id", "=", team.id)
          .executeTakeFirst();
      await receive(
        db,
        operationsTeamEvent("Operations team archived", {
          ...team,
          archived: true,
          version: 2,
        }),
      );
      expect(await held()).toEqual({ archived: true, version: 2 });

      await receive(db, operationsTeamEvent(reopened, { ...team, version: 3 }));

      expect(await held()).toEqual({ archived: false, version: 3 });
    }
  });

  it("keep an Archived record, still naming its Pay run", async () => {
    const { id, account, legalEntity, payGroup } = await payRunReceived();
    await receive(db, accountEvent("Account added", account));
    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    await receive(db, payGroupEvent("Pay group added", payGroup));

    await receive(
      db,
      accountEvent("Account archived", {
        ...account,
        archived: true,
        version: 2,
      }),
    );
    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        ...legalEntity,
        archived: true,
        version: 2,
      }),
    );
    await receive(
      db,
      payGroupEvent("Pay group archived", {
        ...payGroup,
        archived: true,
        version: 2,
      }),
    );

    expect(await track.readPayRun(id)).toMatchObject({
      payGroup: { name: "Monthly" },
      legalEntity: { name: "Acme Payroll Ltd" },
      account: { name: "Acme Construction" },
    });
  });
});
