// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  payrollProviderEvent,
  payrollProviderRecord,
  testId,
  workerEvent,
  workerRecord,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();

type Copy =
  | "workerCopies"
  | "accountCopies"
  | "legalEntityCopies"
  | "payGroupCopies"
  | "payrollProviderCopies"
  | "operationsTeamCopies";

const copy = (table: Copy, id: string) =>
  db.selectFrom(table).selectAll().where("id", "=", id).executeTakeFirst();

/** What each Copy hears of the record `id` at `version`, Archived or not. */
const events: Record<
  Copy,
  (at: { id: string; version: number; archived: boolean }) => ReceivedEvent
> = {
  workerCopies: (at) =>
    workerEvent(
      "Worker changed",
      workerRecord({ ...at, accountId: null, payGroupId: null }),
    ),
  accountCopies: (at) => accountEvent("Account changed", accountRecord(at)),
  legalEntityCopies: (at) =>
    legalEntityEvent("Legal Entity changed", legalEntityRecord(at)),
  payGroupCopies: (at) =>
    payGroupEvent(
      "Pay group changed",
      payGroupRecord({ ...at, legalEntityId: testId("N") }),
    ),
  payrollProviderCopies: (at) =>
    payrollProviderEvent("Payroll provider changed", payrollProviderRecord(at)),
  operationsTeamCopies: (at) =>
    operationsTeamEvent("Operations team changed", operationsTeamRecord(at)),
};

describe("Files' Copies", () => {
  it.each(Object.keys(events) as Copy[])(
    "%s apply in version order, whatever order they arrive in",
    async (table) => {
      const id = testId();
      const second = events[table]({ id, version: 2, archived: true });
      await receive(db, second);
      // A repeat, and an older one arriving late.
      await receive(db, second);
      await receive(db, events[table]({ id, version: 1, archived: false }));

      expect(await copy(table, id)).toMatchObject({
        archived: true,
        version: 2,
      });

      await receive(db, events[table]({ id, version: 3, archived: false }));
      expect(await copy(table, id)).toMatchObject({
        archived: false,
        version: 3,
      });
    },
  );

  it("keep a Worker's name, email, Country, Account and Pay group", async () => {
    const accountId = testId("A");
    const payGroupId = testId("P");
    const worker = workerRecord({
      name: "Wendy Park",
      email: "Wendy@Example.com",
      country: "PT",
      accountId,
      payGroupId,
    });

    await receive(db, workerEvent("Worker added", worker));

    expect(await copy("workerCopies", worker.id)).toEqual({
      id: worker.id,
      name: "Wendy Park",
      email: "wendy@example.com",
      country: "PT",
      accountId,
      payGroupId,
      archived: false,
      version: 1,
    });
  });

  it("keep an Account's name, Country, Owner and members", async () => {
    const account = accountRecord({
      ownerEmail: "Owner@Example.com",
      members: [{ email: "Paula@Example.com", roles: ["payroll_manager"] }],
    });

    await receive(db, accountEvent("Account added", account));

    expect(await copy("accountCopies", account.id)).toEqual({
      id: account.id,
      name: "Acme Construction",
      country: "GB",
      ownerEmail: "owner@example.com",
      memberEmails: ["paula@example.com"],
      archived: false,
      version: 1,
    });
  });

  it("keep whom a Legal Entity and a Pay group belong to", async () => {
    const accountId = testId("A");
    const operationsTeamId = testId("T");
    const payrollProviderId = testId("V");
    const own = testId("V");
    const legalEntity = legalEntityRecord({
      accountId,
      operationsTeamId,
      payrollProviderId,
    });
    const payGroup = payGroupRecord({
      legalEntityId: legalEntity.id,
      payrollProviderId: own,
    });

    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    await receive(db, payGroupEvent("Pay group added", payGroup));

    expect(await copy("legalEntityCopies", legalEntity.id)).toEqual({
      id: legalEntity.id,
      legalName: "Acme Payroll Ltd",
      country: "GB",
      accountId,
      operationsTeamId,
      payrollProviderId,
      archived: false,
      version: 1,
    });
    expect(await copy("payGroupCopies", payGroup.id)).toEqual({
      id: payGroup.id,
      legalEntityId: legalEntity.id,
      payrollProviderId: own,
      archived: false,
      version: 1,
    });
  });

  it("keep a Payroll provider's members and Overseas basis, until it has none", async () => {
    const provider = payrollProviderRecord({
      country: "US",
      members: [{ email: "pat@payco.test", endsOn: "2027-05-01" }],
      overseasBasis: { country: "US", reviewDate: "2027-03-31" },
    });

    await receive(db, payrollProviderEvent("Payroll provider added", provider));

    expect(await copy("payrollProviderCopies", provider.id)).toEqual({
      id: provider.id,
      name: "PayCo",
      kind: "partner",
      country: "US",
      memberEmails: ["pat@payco.test"],
      overseasBasisCountry: "US",
      overseasBasisReviewDate: "2027-03-31",
      archived: false,
      version: 1,
    });

    await receive(
      db,
      payrollProviderEvent("Payroll provider changed", {
        ...provider,
        overseasBasis: null,
        version: 2,
      }),
    );
    expect(await copy("payrollProviderCopies", provider.id)).toMatchObject({
      overseasBasisCountry: null,
      overseasBasisReviewDate: null,
    });
  });

  it.each([
    ["the kind it says", { kind: "hr" }, "hr"],
    ["Payroll, from a publisher a deploy behind that says none", {}, "payroll"],
  ])("keep an Operations team's Team kind: %s", async (_case, says, kind) => {
    const team = operationsTeamRecord(says);

    await receive(db, operationsTeamEvent("Operations team added", team));

    expect(await copy("operationsTeamCopies", team.id)).toMatchObject({ kind });
  });

  it("keep the members held when an Event, from a publisher a deploy behind, names none", async () => {
    const team = operationsTeamRecord({ members: [{ email: "ola@ops.test" }] });
    const changed = (
      members: { email: string }[] | undefined,
      version: number,
    ) =>
      operationsTeamEvent("Operations team changed", {
        ...team,
        members,
        version,
      });
    await receive(db, operationsTeamEvent("Operations team added", team));

    await receive(db, changed(undefined, 2));
    expect(await copy("operationsTeamCopies", team.id)).toMatchObject({
      memberEmails: ["ola@ops.test"],
      version: 2,
    });

    await receive(db, changed([], 3));
    expect(await copy("operationsTeamCopies", team.id)).toMatchObject({
      memberEmails: [],
    });
  });
});

describe("Cached lists", () => {
  const cache = listCache<DB>(db);
  const fetched = new Date("2026-12-05T10:00:00.000Z");
  const key = (email: string) => ({
    email,
    relation: "can_exchange_files",
    type: "account",
  });

  /** Caches a list for each of `emails`, as a list's miss would. */
  async function cached(...emails: string[]) {
    for (const email of emails) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
    }
  }

  /** Those of `emails` whose list was cleared. */
  async function cleared(...emails: string[]) {
    const gone: string[] = [];
    for (const email of emails) {
      const list = await cache.get(key(email));
      if (list?.fetchedAt.getTime() === 0) gone.push(email);
    }
    return gone;
  }

  const people = [
    "held@people.test",
    "before@people.test",
    "now@people.test",
    "bystander@people.test",
  ];

  /** `event`, its detail also saying what the record was `before`. */
  function saying(event: ReceivedEvent, before: object): ReceivedEvent {
    Object.assign(event.detail, { before });
    return event;
  }

  const member = (email: string) => ({ email, endsOn: "2027-05-01" });

  // Each names someone the Copy held, someone only `before` names, as when
  // the Copy missed an Event, and someone new.
  const changes: [string, () => [ReceivedEvent, ReceivedEvent]][] = [
    [
      "a Worker's",
      () => {
        const worker = workerRecord({
          email: "held@people.test",
          accountId: null,
          payGroupId: null,
        });
        const now = { ...worker, email: "Now@People.test", version: 3 };
        return [
          workerEvent("Worker added", worker),
          saying(workerEvent("Worker changed", now), {
            email: "Before@People.test",
          }),
        ];
      },
    ],
    [
      "an Account's",
      () => {
        const account = accountRecord({ ownerEmail: "held@people.test" });
        const now = { ...account, ownerEmail: "Now@People.test", version: 3 };
        return [
          accountEvent("Account added", account),
          saying(accountEvent("Account changed", now), {
            members: [
              { email: "Before@People.test", roles: ["payroll_manager"] },
            ],
          }),
        ];
      },
    ],
    [
      "a Payroll provider's",
      () => {
        const provider = payrollProviderRecord({
          members: [member("held@people.test")],
        });
        const now = {
          ...provider,
          members: [member("Now@People.test")],
          version: 3,
        };
        return [
          payrollProviderEvent("Payroll provider added", provider),
          saying(payrollProviderEvent("Payroll provider changed", now), {
            members: [member("Before@People.test")],
          }),
        ];
      },
    ],
    [
      "an Operations team's",
      () => {
        const team = operationsTeamRecord({
          members: [{ email: "held@people.test" }],
        });
        const now = {
          ...team,
          members: [{ email: "Now@People.test" }],
          version: 3,
        };
        return [
          operationsTeamEvent("Operations team added", team),
          saying(operationsTeamEvent("Operations team changed", now), {
            members: [{ email: "Before@People.test" }],
          }),
        ];
      },
    ],
  ];

  it.each(changes)(
    "are cleared for %s people before and after, and nobody else",
    async (_, change) => {
      const [added, changed] = change();
      await receive(db, added);
      await cached(...people);

      await receive(db, changed);

      expect(await cleared(...people)).toEqual(people.slice(0, 3));
    },
  );

  it.each(changes)(
    "stay for a repeat, or a late, older one, of %s Events",
    async (_, change) => {
      const [added, changed] = change();
      await receive(db, changed);
      await cached(...people);

      await receive(db, changed);
      await receive(db, added);

      expect(await cleared(...people)).toEqual([]);
    },
  );

  it("are cleared for a Payroll provider's members when it's Archived", async () => {
    const provider = payrollProviderRecord({
      members: [member("archived@people.test")],
    });
    await receive(db, payrollProviderEvent("Payroll provider added", provider));
    await cached("archived@people.test");

    await receive(
      db,
      payrollProviderEvent("Payroll provider archived", {
        ...provider,
        archived: true,
        version: 2,
      }),
    );

    expect(await cleared("archived@people.test")).toHaveLength(1);
  });

  it("stay when a record is only announced again, to refill the Copy", async () => {
    await cached("announced@people.test");

    await receive(
      db,
      operationsTeamEvent(
        "Operations team announced",
        operationsTeamRecord({ members: [{ email: "announced@people.test" }] }),
      ),
    );

    expect(await cleared("announced@people.test")).toEqual([]);
  });
});
