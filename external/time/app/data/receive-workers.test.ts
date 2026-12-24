// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  WorkerAnnouncedEvent,
  WorkerDetailType,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { readHistory } from "@poc/history";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";

// Time's Copy of Workers, filled from Worker's Events: the whole Worker but
// its audit fields.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
/** Acme Construction, seeded with its Owner and two members. */
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
/** Brightside Homes, seeded with its Owner and no members. */
const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** A Worker Time's Copy doesn't hold. */
const ada: WorkerRecord = {
  id: "01KH00000000000000000000W1",
  name: "Ada Lovelace",
  role: "Engineer",
  location: "London",
  status: "Active",
  email: "ada@example.com",
  country: "GB",
  region: "GB-ENG",
  startDate: "2026-01-05",
  accountId: acme,
  payGroupId: "01KH00000000000000000000P1",
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
/** A hand-made Worker Event, as Worker publishes it. */
function event(
  detailType: WorkerDetailType | WorkerAnnouncedEvent["detailType"],
  worker: Partial<WorkerRecord> = {},
  before?: Record<string, unknown>,
): WorkerEvent | WorkerAnnouncedEvent {
  events += 1;
  return {
    source: "poc.worker",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      worker: { ...ada, ...worker },
      ...(before && { before }),
    },
  };
}

const copyOf = (id: string) =>
  db
    .selectFrom("workerCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Worker's Events into Time's Copy of Workers", () => {
  it("adds a Worker it hasn't seen, keeping the whole Worker but its audit fields", async () => {
    await receive(db, event("Worker added"));

    expect(await copyOf(ada.id)).toEqual({
      id: ada.id,
      name: "Ada Lovelace",
      role: "Engineer",
      location: "London",
      status: "Active",
      email: "ada@example.com",
      country: "GB",
      region: "GB-ENG",
      startDate: "2026-01-05",
      serviceDate: null,
      leavingDate: null,
      accountId: acme,
      payGroupId: "01KH00000000000000000000P1",
      archived: false,
      version: 1,
    });
  });

  it("keeps the Leaving date, and none from a publisher before Workers had one", async () => {
    const id = "01KH00000000000000000000W4";
    await receive(db, event("Worker added", { id, leavingDate: "2027-03-31" }));
    expect(await copyOf(id)).toMatchObject({ leavingDate: "2027-03-31" });

    await receive(
      db,
      event("Worker changed", { id, leavingDate: undefined, version: 2 }),
    );
    expect(await copyOf(id)).toMatchObject({ leavingDate: null });
  });

  it("keeps the Service date, and none from an Event without one", async () => {
    const id = "01KH00000000000000000000W5";
    await receive(db, event("Worker added", { id, serviceDate: "2002-03-01" }));
    expect(await copyOf(id)).toMatchObject({ serviceDate: "2002-03-01" });

    await receive(
      db,
      event("Worker changed", { id, serviceDate: null, version: 2 }),
    );
    expect(await copyOf(id)).toMatchObject({ serviceDate: null });

    await receive(
      db,
      event("Worker announced", { id, serviceDate: "2002-04-01", version: 3 }),
    );
    expect(await copyOf(id)).toMatchObject({ serviceDate: "2002-04-01" });

    // From a publisher before Workers had one.
    await receive(db, event("Worker changed", { id, version: 4 }));
    expect(await copyOf(id)).toMatchObject({ serviceDate: null });
  });

  it.each([
    [
      "Worker changed",
      "01KH00000000000000000000V1",
      { name: "Ada King", version: 2 },
    ],
    [
      "Worker archived",
      "01KH00000000000000000000V2",
      { archived: true, version: 3 },
    ],
    [
      "Worker restored",
      "01KH00000000000000000000V3",
      { archived: false, version: 4 },
    ],
    [
      "Worker announced",
      "01KH00000000000000000000V4",
      { role: "Countess", version: 5 },
    ],
  ] as const)(
    "applies %s at a higher version",
    async (detailType, id, worker) => {
      await receive(
        db,
        event("Worker added", {
          id,
          archived: !("archived" in worker && worker.archived),
        }),
      );

      await receive(db, event(detailType, { id, ...worker }));

      expect(await copyOf(id)).toMatchObject(worker);
    },
  );

  it("ignores an older version arriving after a newer one", async () => {
    const id = "01KH00000000000000000000W2";
    await receive(
      db,
      event("Worker changed", { id, name: "Ada King", version: 3 }),
    );

    await receive(
      db,
      event("Worker changed", { id, name: "Ada Byron", version: 2 }),
    );

    expect(await copyOf(id)).toMatchObject({ name: "Ada King", version: 3 });
  });

  it("keeps a Worker with no Region or Pay group as none", async () => {
    const id = "01KH00000000000000000000W3";

    // As a publisher from before Workers had them sends it.
    await receive(
      db,
      event("Worker added", { id, region: undefined, payGroupId: undefined }),
    );

    expect(await copyOf(id)).toMatchObject({ region: null, payGroupId: null });
  });
});

describe("clearing Time's cached lists from Worker's Events", () => {
  const cache = listCache(db);
  const key = (email: string) => ({
    email,
    relation: "can_view",
    type: "worker",
  });
  const fetched = new Date("2026-12-09T09:00:00Z");
  /** Each of `emails` has a cached Worker list, fetched at `fetched`. */
  async function cached(...emails: string[]) {
    for (const email of emails) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
    }
  }
  /** Which of `emails` have had their cached list cleared. */
  async function cleared(...emails: string[]) {
    const found: string[] = [];
    for (const email of emails) {
      const entry = await cache.get(key(email));
      if (entry?.fetchedAt.getTime() === 0) found.push(email);
    }
    return found;
  }

  /** Acme's Owner and members, and Brightside's Owner, from the seed. */
  const acmeUsers = [
    "priyashah@recipher.co.uk",
    "paulagrant@recipher.co.uk",
    "wendycole@recipher.co.uk",
  ];
  const brightsideOwner = "tomhughes@recipher.co.uk";
  const bystander = "saranilsson@recipher.co.uk";

  it("clears the Worker's email before and after, and their Accounts' Owners and members before and after", async () => {
    const id = "01KH00000000000000000000C1";
    await receive(
      db,
      event("Worker added", { id, email: "old@time.test", accountId: acme }),
    );
    await cached(
      "old@time.test",
      "new@time.test",
      ...acmeUsers,
      brightsideOwner,
      bystander,
    );

    await receive(
      db,
      event(
        "Worker changed",
        {
          id,
          email: " New@Time.TEST",
          accountId: brightside,
          version: 2,
        },
        { email: "old@time.test", accountId: acme },
      ),
    );

    expect(
      await cleared(
        "old@time.test",
        "new@time.test",
        ...acmeUsers,
        brightsideOwner,
        bystander,
      ),
    ).toEqual([
      "old@time.test",
      "new@time.test",
      ...acmeUsers,
      brightsideOwner,
    ]);
  });

  it("clears only the Worker's own email when they're on no Account", async () => {
    const id = "01KH00000000000000000000C2";
    await cached("solo@time.test", ...acmeUsers);

    await receive(
      db,
      event("Worker added", { id, email: "solo@time.test", accountId: null }),
    );

    expect(await cleared("solo@time.test", ...acmeUsers)).toEqual([
      "solo@time.test",
    ]);
  });

  it("clears nothing for a repeat or an older version", async () => {
    const id = "01KH00000000000000000000C3";
    const changed = event("Worker changed", {
      id,
      email: "repeat@time.test",
      version: 2,
    });
    await receive(db, changed);
    await cached("repeat@time.test", ...acmeUsers);

    await receive(db, changed);
    await receive(
      db,
      event("Worker added", { id, email: "repeat@time.test", version: 1 }),
    );

    expect(await copyOf(id)).toMatchObject({ version: 2 });
    expect(await cleared("repeat@time.test", ...acmeUsers)).toEqual([]);
  });

  it("clears nothing for Worker announced, which only fills the Copy", async () => {
    const id = "01KH00000000000000000000C4";
    await cached("announced@time.test", ...acmeUsers);

    await receive(
      db,
      event("Worker announced", { id, email: "announced@time.test" }),
    );

    expect(await copyOf(id)).toMatchObject({ email: "announced@time.test" });
    expect(await cleared("announced@time.test", ...acmeUsers)).toEqual([]);
  });
});

describe("a Worker's Leaving date changing under Open Absence", () => {
  const policies = createPoliciesData(db, by, memoryPublisher());
  /** Wednesday 17 June 2026. */
  const today = "2026-06-17";

  /**
   * A Worker leaving on Friday 12 June with Open Absence from Monday 8th,
   * written through Wednesday 10th.
   */
  async function openAbsence(id: string, timeOffId: string) {
    const added = await policies.addType({
      name: `Sickness ${id.slice(-2)}`,
      family: "absence",
    });
    if (!added.ok) throw new Error("The Type was refused");
    await receive(
      db,
      event("Worker added", { id, leavingDate: "2026-06-12" }),
      today,
    );
    await owner
      .insertInto("timeOff")
      .values({
        id: timeOffId,
        workerId: id,
        typeId: added.value.id,
        state: "recorded",
        firstDay: "2026-06-08",
        lastDay: null,
        countedTo: "2026-06-10",
        createdBy: by,
        updatedBy: by,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values(
        ["2026-06-08", "2026-06-09", "2026-06-10"].map((date) => ({
          timeOffId,
          date,
          amount: "1",
          minutes: 480,
        })),
      )
      .execute();
  }

  const written = (timeOffId: string) =>
    Promise.all([
      db
        .selectFrom("timeOffDays")
        .select("date")
        .where("timeOffId", "=", timeOffId)
        .orderBy("date")
        .execute()
        .then((rows) => rows.map(({ date }) => date)),
      db
        .selectFrom("timeOff")
        .select("countedTo")
        .where("id", "=", timeOffId)
        .executeTakeFirstOrThrow()
        .then(({ countedTo }) => countedTo),
    ]);

  it("first writes it up to today, stopping at the old Leaving date, with no Change or Event", async () => {
    const id = "01KH00000000000000000000L1";
    const timeOffId = "01KH00000000000000000000T1";
    await openAbsence(id, timeOffId);
    const outbox = await db.selectFrom("outbox").select("id").execute();

    await receive(
      db,
      event("Worker changed", { id, leavingDate: null, version: 2 }),
      today,
    );

    expect(await written(timeOffId)).toEqual([
      ["2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11", "2026-06-12"],
      today,
    ]);
    expect(await copyOf(id)).toMatchObject({ leavingDate: null });
    const { changes } = await readHistory(db, {
      records: [{ record: "time-off", id: timeOffId }],
    });
    expect(changes).toEqual([]);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual(
      outbox,
    );
  });

  it("leaves it unwritten when the Leaving date doesn't change, or the Event is a repeat", async () => {
    const id = "01KH00000000000000000000L2";
    const timeOffId = "01KH00000000000000000000T2";
    await openAbsence(id, timeOffId);

    await receive(
      db,
      event("Worker changed", {
        id,
        name: "Ada King",
        leavingDate: "2026-06-12",
        version: 2,
      }),
      today,
    );
    await receive(
      db,
      event("Worker changed", { id, leavingDate: null, version: 1 }),
      today,
    );

    expect(await written(timeOffId)).toEqual([
      ["2026-06-08", "2026-06-09", "2026-06-10"],
      "2026-06-10",
    ]);
  });
});
