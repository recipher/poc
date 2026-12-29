// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountAnnouncedEvent,
  AccountDetailType,
  AccountEvent,
  AccountRecord,
  LegalEntityRecord,
  PayGroupRecord,
  PayRunRecord,
  WorkerAnnouncedEvent,
  WorkerDetailType,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { memoryNudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive as receiveNudging } from "./receive.server.ts";

const db = await testDb<DB>();

const receive = (db: Kysely<DB>, event: ReceivedEvent) =>
  receiveNudging(db, event, memoryNudger());

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const mia: WorkerRecord = {
  id: "01KH00000000000000000000W1",
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  email: "mia.novak@example.com",
  country: "GB",
  startDate: "2026-02-02",
  accountId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const acme: AccountRecord = {
  id: "01KH00000000000000000000A1",
  name: "Acme Construction",
  ownerEmail: "priyashah@recipher.co.uk",
  country: "GB",
  plan: "Team",
  status: "Trial",
  customerSince: "2021-03-14",
  seats: 3,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
const nextId = () => {
  events += 1;
  return `01KH0000000000000000000E${String(events).padStart(2, "0")}`;
};

function workerEvent(
  detailType: WorkerDetailType | WorkerAnnouncedEvent["detailType"],
  worker: Partial<WorkerRecord> = {},
): WorkerEvent | WorkerAnnouncedEvent {
  return {
    source: "poc.worker",
    detailType,
    detail: { id: nextId(), by, worker: { ...mia, ...worker } },
  };
}

function accountEvent(
  detailType: AccountDetailType | AccountAnnouncedEvent["detailType"],
  account: Partial<AccountRecord> = {},
): AccountEvent | AccountAnnouncedEvent {
  return {
    source: "poc.account",
    detailType,
    detail: { id: nextId(), by, account: { ...acme, ...account } },
  };
}

const miaCopy = {
  id: mia.id,
  name: "Mia Novak",
  status: "Active",
  email: "mia.novak@example.com",
  country: "GB",
  accountId: null,
  payGroupId: null,
  startDate: "2026-02-02",
  leavingDate: null,
  archived: false,
  version: 1,
};
const acmeCopy = {
  id: acme.id,
  name: "Acme Construction",
  status: "Trial",
  ownerEmail: "priyashah@recipher.co.uk",
  memberEmails: [],
  archived: false,
  version: 1,
};

const workerCopy = (id: string) =>
  db
    .selectFrom("workerCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

const accountCopy = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Worker's Events into Home's Copy of Workers", () => {
  it("adds a Worker it hasn't seen", async () => {
    await receive(db, workerEvent("Worker added"));

    expect(await workerCopy(mia.id)).toEqual({
      ...miaCopy,
      id: mia.id,
      status: "Active",
      archived: false,
      version: 1,
    });
  });

  it("applies a higher version", async () => {
    const id = "01KH00000000000000000000W2";
    await receive(db, workerEvent("Worker added", { id }));

    await receive(
      db,
      workerEvent("Worker changed", { id, status: "On leave", version: 2 }),
    );

    expect(await workerCopy(id)).toEqual({
      ...miaCopy,
      id,
      status: "On leave",
      archived: false,
      version: 2,
    });
  });

  it("changes nothing for a duplicate of the version it holds", async () => {
    const id = "01KH00000000000000000000W3";
    await receive(db, workerEvent("Worker changed", { id, version: 3 }));

    await receive(
      db,
      workerEvent("Worker changed", { id, status: "Inactive", version: 3 }),
    );

    expect(await workerCopy(id)).toMatchObject({
      status: "Active",
      version: 3,
    });
  });

  it("changes nothing for an older version arriving late, and adds a Worker whose change arrives first", async () => {
    const id = "01KH00000000000000000000W4";
    await receive(
      db,
      workerEvent("Worker changed", { id, status: "On leave", version: 2 }),
    );
    expect(await workerCopy(id)).toEqual({
      ...miaCopy,
      id,
      status: "On leave",
      archived: false,
      version: 2,
    });

    await receive(db, workerEvent("Worker added", { id, version: 1 }));

    expect(await workerCopy(id)).toMatchObject({
      status: "On leave",
      version: 2,
    });
  });

  it("keeps an Archived Worker, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000W5";
    await receive(db, workerEvent("Worker added", { id }));

    await receive(
      db,
      workerEvent("Worker archived", { id, archived: true, version: 2 }),
    );
    expect(await workerCopy(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      workerEvent("Worker restored", { id, archived: false, version: 3 }),
    );
    expect(await workerCopy(id)).toMatchObject({ archived: false, version: 3 });
  });
});

describe("receiving Account's Events into Home's Copy of Accounts", () => {
  it("adds an Account it hasn't seen", async () => {
    await receive(db, accountEvent("Account added"));

    expect(await accountCopy(acme.id)).toEqual({
      ...acmeCopy,
      id: acme.id,
      status: "Trial",
      archived: false,
      version: 1,
    });
  });

  it("applies a higher version", async () => {
    const id = "01KH00000000000000000000A2";
    await receive(db, accountEvent("Account added", { id }));

    await receive(
      db,
      accountEvent("Account changed", { id, status: "Active", version: 2 }),
    );

    expect(await accountCopy(id)).toEqual({
      ...acmeCopy,
      id,
      status: "Active",
      archived: false,
      version: 2,
    });
  });

  it("changes nothing for a duplicate of the version it holds", async () => {
    const id = "01KH00000000000000000000A3";
    await receive(db, accountEvent("Account changed", { id, version: 3 }));

    await receive(
      db,
      accountEvent("Account changed", { id, status: "Churned", version: 3 }),
    );

    expect(await accountCopy(id)).toMatchObject({
      status: "Trial",
      version: 3,
    });
  });

  it("changes nothing for an older version arriving late, and adds an Account whose change arrives first", async () => {
    const id = "01KH00000000000000000000A4";
    await receive(
      db,
      accountEvent("Account changed", { id, status: "Churned", version: 2 }),
    );
    expect(await accountCopy(id)).toEqual({
      ...acmeCopy,
      id,
      status: "Churned",
      archived: false,
      version: 2,
    });

    await receive(db, accountEvent("Account added", { id, version: 1 }));

    expect(await accountCopy(id)).toMatchObject({
      status: "Churned",
      version: 2,
    });
  });

  it("keeps an Archived Account, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000A5";
    await receive(db, accountEvent("Account added", { id }));

    await receive(
      db,
      accountEvent("Account archived", { id, archived: true, version: 2 }),
    );
    expect(await accountCopy(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      accountEvent("Account restored", { id, archived: false, version: 3 }),
    );
    expect(await accountCopy(id)).toMatchObject({
      archived: false,
      version: 3,
    });
  });
});

describe("receiving Account announced into Home's Copy of Accounts", () => {
  it("adds an Account it hasn't seen, as npm run announce fills a Copy", async () => {
    const id = "01KH00000000000000000000A6";

    await receive(
      db,
      accountEvent("Account announced", { id, archived: true, version: 4 }),
    );

    expect(await accountCopy(id)).toEqual({
      ...acmeCopy,
      id,
      status: "Trial",
      archived: true,
      version: 4,
    });
  });

  it("changes nothing for an older version than the Copy's", async () => {
    const id = "01KH00000000000000000000A7";
    await receive(
      db,
      accountEvent("Account changed", { id, status: "Churned", version: 3 }),
    );

    await receive(
      db,
      accountEvent("Account announced", { id, status: "Active", version: 2 }),
    );

    expect(await accountCopy(id)).toMatchObject({
      status: "Churned",
      version: 3,
    });
  });

  it("changes nothing, and nudges nobody, when announced again", async () => {
    const id = "01KH00000000000000000000A8";
    await receive(db, accountEvent("Account announced", { id, version: 2 }));
    const before = await accountCopy(id);
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      accountEvent("Account announced", { id, version: 2 }),
      nudged,
    );

    expect(await accountCopy(id)).toEqual(before);
    expect(nudged.nudged).toEqual([]);
  });
});

describe("receiving Worker announced into Home's Copy of Workers", () => {
  it("adds a Worker it hasn't seen, as npm run announce fills a Copy", async () => {
    const id = "01KH00000000000000000000W6";

    await receive(
      db,
      workerEvent("Worker announced", { id, archived: true, version: 4 }),
    );

    expect(await workerCopy(id)).toEqual({
      ...miaCopy,
      id,
      status: "Active",
      archived: true,
      version: 4,
    });
  });

  it("changes nothing for an older version than the Copy's", async () => {
    const id = "01KH00000000000000000000W7";
    await receive(
      db,
      workerEvent("Worker changed", { id, status: "Inactive", version: 3 }),
    );

    await receive(
      db,
      workerEvent("Worker announced", { id, status: "Active", version: 2 }),
    );

    expect(await workerCopy(id)).toMatchObject({
      status: "Inactive",
      version: 3,
    });
  });
});

describe("receiving one kind of Event", () => {
  it("leaves the other kind's Copy alone, even for the same id", async () => {
    const id = "01KH00000000000000000000X1";

    await receive(db, workerEvent("Worker added", { id }));

    expect(await workerCopy(id)).toBeDefined();
    expect(await accountCopy(id)).toBeUndefined();
  });
});

describe("nudging Home's pages once its Copies have changed", () => {
  it("sends one worker Nudge on Home's topic for each change to the Copy of Workers", async () => {
    const id = "01KH00000000000000000000N1";
    const nudged = memoryNudger();

    await receiveNudging(db, workerEvent("Worker added", { id }), nudged);
    await receiveNudging(
      db,
      workerEvent("Worker archived", { id, archived: true, version: 2 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([
      { app: "home", nudge: { kind: "worker", id } },
      { app: "home", nudge: { kind: "worker", id } },
    ]);
  });

  it("sends one account Nudge on Home's topic for a change to the Copy of Accounts", async () => {
    const id = "01KH00000000000000000000N2";
    const nudged = memoryNudger();

    await receiveNudging(db, accountEvent("Account added", { id }), nudged);

    expect(nudged.nudged).toEqual([
      { app: "home", nudge: { kind: "account", id } },
    ]);
  });

  it("sends none for a duplicate or stale Event", async () => {
    const id = "01KH00000000000000000000N3";
    await receive(db, workerEvent("Worker changed", { id, version: 2 }));
    await receive(db, accountEvent("Account changed", { id, version: 2 }));
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      workerEvent("Worker changed", { id, version: 2 }),
      nudged,
    );
    await receiveNudging(
      db,
      workerEvent("Worker added", { id, version: 1 }),
      nudged,
    );
    await receiveNudging(
      db,
      accountEvent("Account changed", { id, version: 2 }),
      nudged,
    );
    await receiveNudging(
      db,
      accountEvent("Account added", { id, version: 1 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([]);
  });

  it("still updates the Copy, and doesn't throw, when the Nudge fails", async () => {
    const id = "01KH00000000000000000000N4";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await receiveNudging(
      db,
      workerEvent("Worker added", { id, status: "On leave" }),
      memoryNudger({ throws: new Error("IoT is down") }),
    );

    expect(await workerCopy(id)).toMatchObject({ status: "On leave" });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("receiving Settings' Email changed", () => {
  it("ignores it: Worker's and Account's own Events bring the new email", async () => {
    const workers = await db.selectFrom("workerCopies").selectAll().execute();
    const accounts = await db.selectFrom("accountCopies").selectAll().execute();
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      {
        source: "poc.settings",
        detailType: "Email changed",
        detail: {
          id: "01KH00000000000000000000C1",
          userId: "auth0|mia",
          from: "mia.novak@example.com",
          to: "mia@novak.test",
          at: "2026-12-08T10:00:00.000Z",
        },
      },
      nudged,
    );

    expect(await db.selectFrom("workerCopies").selectAll().execute()).toEqual(
      workers,
    );
    expect(await db.selectFrom("accountCopies").selectAll().execute()).toEqual(
      accounts,
    );
    expect(nudged.nudged).toEqual([]);
  });
});

describe("keeping what Home shows of a Worker and an Account", () => {
  it("keeps a Worker's Account, Pay group and Leaving date", async () => {
    const id = "01KH00000000000000000000K1";
    const kept = {
      accountId: acme.id,
      payGroupId: "01KH00000000000000000000G1",
      leavingDate: "2027-01-15",
    };

    await receive(db, workerEvent("Worker added", { id, ...kept }));

    expect(await workerCopy(id)).toEqual({ ...miaCopy, id, ...kept });
  });

  it("keeps an Account's Owner and members by email, as keys", async () => {
    const id = "01KH00000000000000000000K2";

    await receive(
      db,
      accountEvent("Account added", {
        id,
        ownerEmail: " Priya@Example.com",
        members: [{ email: "Wendy@Example.com", roles: ["payroll_manager"] }],
      }),
    );

    expect(await accountCopy(id)).toMatchObject({
      ownerEmail: "priya@example.com",
      memberEmails: ["wendy@example.com"],
    });
  });

  it("keeps an Account's members as they were from an Event that carries none", async () => {
    const id = "01KH00000000000000000000K3";
    const members = [{ email: "wendy@example.com", roles: [] }];
    await receive(db, accountEvent("Account added", { id, members }));

    await receive(db, accountEvent("Account changed", { id, version: 2 }));

    expect(await accountCopy(id)).toMatchObject({
      memberEmails: ["wendy@example.com"],
      version: 2,
    });
  });
});

describe("a row from before Home's Copies kept more than a status", () => {
  const old = { status: "Active", archived: false, version: 3 };

  it("is filled, and nudges, when its record is announced at the version it already holds", async () => {
    const worker = "01KH00000000000000000000F1";
    const account = "01KH00000000000000000000F2";
    await db
      .insertInto("workerCopies")
      .values({ id: worker, ...old })
      .execute();
    await db
      .insertInto("accountCopies")
      .values({ id: account, ...old })
      .execute();
    const nudged = memoryNudger();

    const announceBoth = async () => {
      await receiveNudging(
        db,
        workerEvent("Worker announced", { id: worker, version: 3 }),
        nudged,
      );
      await receiveNudging(
        db,
        accountEvent("Account announced", {
          id: account,
          version: 3,
          members: [{ email: "wendy@example.com", roles: [] }],
        }),
        nudged,
      );
    };
    await announceBoth();
    // Once filled, it's like any other: announcing it again changes nothing.
    await announceBoth();

    expect(await workerCopy(worker)).toEqual({
      ...miaCopy,
      id: worker,
      version: 3,
    });
    expect(await accountCopy(account)).toEqual({
      ...acmeCopy,
      id: account,
      memberEmails: ["wendy@example.com"],
      version: 3,
    });
    expect(nudged.nudged).toEqual([
      { app: "home", nudge: { kind: "worker", id: worker } },
      { app: "home", nudge: { kind: "account", id: account } },
    ]);
  });

  it("isn't filled by an older version", async () => {
    const id = "01KH00000000000000000000F3";
    await db
      .insertInto("workerCopies")
      .values({ id, ...old })
      .execute();

    await receive(db, workerEvent("Worker changed", { id, version: 2 }));

    expect(await workerCopy(id)).toMatchObject({ name: null, version: 3 });
  });
});

const legalEntity: LegalEntityRecord = {
  id: "01KH00000000000000000000L1",
  legalName: "Acme Construction Ltd",
  country: "GB",
  registrationNumber: "01234567",
  accountId: acme.id,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const payGroup: PayGroupRecord = {
  id: "01KH00000000000000000000G1",
  name: "Monthly",
  legalEntityId: legalEntity.id,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const payRun: PayRunRecord = {
  id: "01KH00000000000000000000R1",
  payGroupId: payGroup.id,
  cycleKind: "regular",
  payDate: "2027-01-29",
  status: "not-started",
  cycleArchived: false,
  milestones: [
    {
      id: "01KH00000000000000000000M1",
      name: "Payroll approval",
      plannedDate: "2027-01-27",
      state: "pending",
      position: 0,
    },
  ],
  version: 1,
};

const entitiesEvent = (detailType: string, record: object) =>
  ({
    source: "poc.entities",
    detailType,
    detail: { id: nextId(), by, ...record },
  }) as ReceivedEvent;
const trackEvent = (detailType: string, run?: PayRunRecord) =>
  ({
    source: "poc.track",
    detailType,
    detail: {
      id: nextId(),
      by,
      payRunId: run?.id ?? payRun.id,
      ...(run && { payRun: run }),
    },
  }) as ReceivedEvent;

const others = [
  {
    of: "Legal Entities",
    table: "legalEntityCopies",
    kind: "legal-entity",
    added: "Legal Entity added",
    changed: "Legal Entity changed",
    announced: "Legal Entity announced",
    event: (detailType: string, id: string, version: number, renamed = false) =>
      entitiesEvent(detailType, {
        legalEntity: {
          ...legalEntity,
          id,
          version,
          ...(renamed && { legalName: "Acme Ltd", archived: true }),
        },
      }),
    kept: {
      legalName: "Acme Construction Ltd",
      country: "GB",
      accountId: acme.id,
      archived: false,
    },
    keptAfter: { legalName: "Acme Ltd", archived: true },
  },
  {
    of: "Pay groups",
    table: "payGroupCopies",
    kind: "pay-group",
    added: "Pay group added",
    changed: "Pay group changed",
    announced: "Pay group announced",
    event: (detailType: string, id: string, version: number, renamed = false) =>
      entitiesEvent(detailType, {
        payGroup: {
          ...payGroup,
          id,
          version,
          ...(renamed && { name: "Monthly salaried", archived: true }),
        },
      }),
    kept: { name: "Monthly", legalEntityId: legalEntity.id, archived: false },
    keptAfter: { name: "Monthly salaried", archived: true },
  },
  {
    of: "Pay runs",
    table: "payRunCopies",
    kind: "pay-run",
    added: "Pay run added",
    changed: "Milestone changed",
    announced: "Pay run announced",
    event: (detailType: string, id: string, version: number, moved = false) =>
      trackEvent(detailType, {
        ...payRun,
        id,
        version,
        ...(moved && {
          status: "blocked",
          cycleArchived: true,
          milestones: [],
        }),
      }),
    kept: {
      payGroupId: payGroup.id,
      cycleKind: "regular",
      payDate: "2027-01-29",
      status: "not-started",
      cycleArchived: false,
      milestones: payRun.milestones,
    },
    keptAfter: { status: "blocked", cycleArchived: true, milestones: [] },
  },
] as const;

describe.each(others)(
  "receiving Events into Home's Copy of $of",
  ({ table, kind, added, changed, announced, event, kept, keptAfter }) => {
    const copy = (id: string) =>
      db
        .selectFrom(table as "payRunCopies")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();

    it("adds one it hasn't seen, applies a higher version, and nudges for each", async () => {
      const id = "01KH00000000000000000000Y1";
      const nudged = memoryNudger();

      await receiveNudging(db, event(added, id, 1), nudged);
      expect(await copy(id)).toEqual({ id, ...kept, version: 1 });

      await receiveNudging(db, event(changed, id, 2, true), nudged);
      expect(await copy(id)).toEqual({
        id,
        ...kept,
        ...keptAfter,
        version: 2,
      });
      expect(nudged.nudged).toEqual([
        { app: "home", nudge: { kind, id } },
        { app: "home", nudge: { kind, id } },
      ]);
    });

    it("changes nothing, and nudges nobody, for a duplicate or an older version", async () => {
      const id = "01KH00000000000000000000Y2";
      await receive(db, event(changed, id, 3));
      const nudged = memoryNudger();

      await receiveNudging(db, event(changed, id, 3, true), nudged);
      await receiveNudging(db, event(added, id, 1, true), nudged);

      expect(await copy(id)).toEqual({ id, ...kept, version: 3 });
      expect(nudged.nudged).toEqual([]);
    });

    it("is filled by one announced again", async () => {
      const id = "01KH00000000000000000000Y3";

      await receive(db, event(announced, id, 5));

      expect(await copy(id)).toEqual({ id, ...kept, version: 5 });
    });
  },
);

describe("receiving Events Home keeps no Copy from", () => {
  const every = async () => ({
    workers: await db.selectFrom("workerCopies").selectAll().execute(),
    accounts: await db.selectFrom("accountCopies").selectAll().execute(),
    legalEntities: await db
      .selectFrom("legalEntityCopies")
      .selectAll()
      .execute(),
    payGroups: await db.selectFrom("payGroupCopies").selectAll().execute(),
    payRuns: await db.selectFrom("payRunCopies").selectAll().execute(),
  });
  const audited = {
    archived: false,
    version: 9,
    updatedAt: "2026-12-05T10:00:00.000Z",
    updatedBy: by,
  };

  it.each([
    [
      "Entities' Operations teams",
      entitiesEvent("Operations team added", {
        operationsTeam: {
          id: acme.id,
          name: "UK Payroll Team",
          country: "GB",
          ...audited,
        },
      }),
    ],
    [
      "Entities' Off-cycles",
      entitiesEvent("Off-cycle announced", {
        offCycle: {
          id: acme.id,
          payGroupId: payGroup.id,
          name: "Spot bonus",
          ...audited,
        },
      }),
    ],
    [
      "Entities' Live Schedules",
      entitiesEvent("Schedule approved", { schedule: { id: acme.id } }),
    ],
    [
      "a Pay run's from a Track a deploy behind, without the Pay run",
      trackEvent("Pay run changed"),
    ],
    [
      "a Milestone's from a Track a deploy behind, without the Pay run",
      trackEvent("Milestone changed"),
    ],
  ])("ignores %s", async (_, event) => {
    const before = await every();
    const nudged = memoryNudger();

    await receiveNudging(db, event, nudged);

    expect(await every()).toEqual(before);
    expect(nudged.nudged).toEqual([]);
  });
});

describe("clearing the lists FGA answered, once who may see what changes", () => {
  const cache = listCache(db);
  const list = (email: string) => ({
    email,
    relation: "can_view",
    type: "account",
  });

  async function cached(...emails: string[]) {
    for (const email of emails) {
      await cache.put(list(email), { ids: [acme.id], fetchedAt: new Date() });
    }
  }

  async function cleared(...emails: string[]) {
    const lists = await Promise.all(
      emails.map((email) => cache.get(list(email))),
    );
    return emails.filter((_, index) => lists[index]?.fetchedAt.getTime() === 0);
  }

  const id = "01KH00000000000000000000Z1";
  const old = "old.owner@example.com";
  const owner = "new.owner@example.com";
  const left = "left@example.com";
  const joined = "joined@example.com";
  const bystander = "bystander@example.com";
  const everyone = [old, owner, left, joined, bystander];
  const member = (email: string, role = "payroll_manager") => ({
    email,
    roles: [role],
  });

  it("clears an Account's Owner and members, before and after a change to them", async () => {
    await receive(
      db,
      accountEvent("Account added", {
        id,
        ownerEmail: old,
        members: [member(left)],
      }),
    );
    await cached(...everyone);

    await receive(
      db,
      accountEvent("Account changed", {
        id,
        ownerEmail: owner,
        members: [member(joined)],
        version: 2,
      }),
    );

    expect(await cleared(...everyone)).toEqual([old, owner, left, joined]);
  });

  it("clears a member whose Account roles changed, though the members are the same", async () => {
    await cached(...everyone);
    const event = accountEvent("Account changed", {
      id,
      ownerEmail: owner,
      members: [member(joined, "workforce_manager")],
      version: 3,
    });
    event.detail.before = { members: [member(joined)] };

    await receive(db, event);

    expect(await cleared(...everyone)).toEqual([owner, joined]);
  });

  it("clears the Owner a new Account gives one to", async () => {
    await cached(...everyone);

    await receive(
      db,
      accountEvent("Account added", {
        id: "01KH00000000000000000000Z2",
        ownerEmail: owner,
      }),
    );

    expect(await cleared(...everyone)).toEqual([owner]);
  });

  it("clears nobody for another change to an Account, a duplicate, or one announced to fill the Copy", async () => {
    await cached(...everyone);
    const same = { ownerEmail: owner, members: [member(joined)] };

    await receive(
      db,
      accountEvent("Account changed", { id, ...same, seats: 9, version: 4 }),
    );
    await receive(
      db,
      accountEvent("Account changed", { id, ownerEmail: old, version: 4 }),
    );
    await receive(
      db,
      accountEvent("Account announced", {
        id: "01KH00000000000000000000Z3",
        ...same,
      }),
    );

    expect(await cleared(...everyone)).toEqual([]);
  });

  const worker = "01KH00000000000000000000Z4";

  it("clears a Worker's email before and after it changes", async () => {
    await receive(
      db,
      workerEvent("Worker added", {
        id: worker,
        email: "Old.Owner@Example.com",
      }),
    );
    await cached(...everyone);

    await receive(
      db,
      workerEvent("Worker changed", { id: worker, email: owner, version: 2 }),
    );

    expect(await cleared(...everyone)).toEqual([old, owner]);
  });

  it("clears a Worker who moves Account, and both Accounts' Owners and members", async () => {
    const from = "01KH00000000000000000000Z5";
    const to = "01KH00000000000000000000Z6";
    await receive(
      db,
      accountEvent("Account added", {
        id: from,
        ownerEmail: old,
        members: [member(left)],
      }),
    );
    await receive(
      db,
      accountEvent("Account added", { id: to, ownerEmail: joined }),
    );
    await receive(
      db,
      workerEvent("Worker changed", {
        id: worker,
        email: owner,
        accountId: from,
        version: 3,
      }),
    );
    await cached(...everyone);

    await receive(
      db,
      workerEvent("Worker changed", {
        id: worker,
        email: owner,
        accountId: to,
        version: 4,
      }),
    );

    expect(await cleared(...everyone)).toEqual([old, owner, left, joined]);
  });

  it("clears by the Event's before for a row from before the Copy kept emails", async () => {
    const id = "01KH00000000000000000000Z7";
    await db
      .insertInto("workerCopies")
      .values({ id, status: "Active", archived: false, version: 1 })
      .execute();
    await cached(...everyone);
    const event = workerEvent("Worker changed", {
      id,
      email: owner,
      version: 2,
    });
    event.detail.before = { email: old };

    await receive(db, event);

    expect(await cleared(...everyone)).toEqual([old, owner]);
  });

  it("clears nobody for another change to a Worker, or one announced to fill the Copy", async () => {
    await cached(...everyone);

    await receive(
      db,
      workerEvent("Worker changed", {
        id: worker,
        email: owner,
        accountId: "01KH00000000000000000000Z6",
        status: "On leave",
        version: 5,
      }),
    );
    await receive(
      db,
      workerEvent("Worker announced", {
        id: "01KH00000000000000000000Z8",
        email: owner,
      }),
    );

    expect(await cleared(...everyone)).toEqual([]);
  });
});

describe("an Operations team's Event", () => {
  it("clears the cached lists of its members before and after, unless it's announced", async () => {
    const cache = listCache(db);
    const fetched = new Date("2026-12-09T09:00:00Z");
    const list = (email: string) => ({
      email,
      relation: "covered_by_hr",
      type: "worker",
    });
    const emails = ["left@team.test", "stays@team.test", "other@team.test"];
    const fetchedAts = () =>
      Promise.all(
        emails.map(async (email) => (await cache.get(list(email)))?.fetchedAt),
      );
    for (const email of emails) {
      await cache.put(list(email), { ids: ["x"], fetchedAt: fetched });
    }
    const event = (
      detailType: "Operations team changed" | "Operations team announced",
    ): ReceivedEvent => ({
      source: "poc.entities",
      detailType,
      detail: {
        id: "01KH0000000000000000000ET1",
        by,
        operationsTeam: {
          id: "01KH00000000000000000000T1",
          name: "UK Team",
          kind: "hr",
          country: "GB",
          region: null,
          members: [{ email: "Stays@team.test" }],
          archived: false,
          version: 2,
          updatedAt: "2026-12-09T10:00:00.000Z",
          updatedBy: by,
        },
        before: {
          members: [{ email: "left@team.test" }, { email: "stays@team.test" }],
        },
      },
    });

    await receive(db, event("Operations team announced"));
    expect(await fetchedAts()).toEqual([fetched, fetched, fetched]);

    await receive(db, event("Operations team changed"));
    expect(await fetchedAts()).toEqual([new Date(0), new Date(0), fetched]);
  });
});
