// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { readHistory } from "@poc/history";
import type { Selectable } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import { createWorkerData } from "../app/data/workers.server.ts";
import { removeNotes } from "../app/test/notes.ts";
import { localSeed, seed } from "./seed.ts";
import type { DB, Workers } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const sanne: Selectable<Workers> = {
  id: "01KE5Q8600QHD3G5NVDNREMKPT",
  name: "Sanne Visser",
  role: "Site supervisor",
  status: "Active",
  location: "Utrecht",
  country: "NL",
  region: "NL-UT",
  email: "sannevisser@recipher.co.uk",
  startDate: "2021-03-15",
  serviceDate: null,
  leavingDate: null,
  // Acme Construction.
  accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
  payGroupId: null,
  archived: false,
  version: 1,
  createdAt: seededAt,
  createdBy: SYSTEM,
  updatedAt: seededAt,
  updatedBy: SYSTEM,
};

/** Where each country the seed may use lies. */
const regions = {
  Europe: [
    "AT",
    "BE",
    "DE",
    "ES",
    "FR",
    "GB",
    "HR",
    "IE",
    "IS",
    "NL",
    "PT",
    "SE",
  ],
  Africa: ["CM", "EG", "SN", "TZ", "UG", "ZA", "ZW"],
  Asia: ["JP", "KR", "KZ", "LK", "MY", "NP", "PH", "VN"],
  "North America": ["DO", "GT", "HN", "US"],
  "South America": ["BO", "CL", "CO", "EC", "PY", "UY"],
  Oceania: ["SB", "TO", "VU", "WS"],
};
const regionOf = (country: string) =>
  Object.entries(regions).find(([, countries]) =>
    countries.includes(country),
  )?.[0] ?? `no region for ${country}`;

const count = (keys: string[]) =>
  keys.reduce(
    (counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1),
    new Map<string, number>(),
  );

/** Cobalt Facilities, as Account seeds it. */
const cobalt = accounts.find(({ name }) => name === "Cobalt Facilities")?.id;

// eslint-disable-next-line poc/cite-the-adr -- #812 holds the parental leave seed's design, recorded nowhere else.
/**
 * The nine Workers on Cobalt Facilities that Time's parental leave is seen
 * with (#812), each Active, with no Leaving date, and started before the
 * Leave year their leave begins in.
 */
const parentalLeaveWorkers = [
  [
    "01KXYD5200T9CS0AK6QT20N7G4",
    "Emily Carter",
    "Site supervisor",
    "Leeds",
    "GB",
    "GB-ENG",
    "emilycarter@recipher.co.uk",
    "2019-09-02",
  ],
  [
    "01KYR5480008MQMG7S7VEB2FQ5",
    "Daniel Okafor",
    "Electrician",
    "London",
    "GB",
    "GB-ENG",
    "danielokafor@recipher.co.uk",
    "2021-01-11",
  ],
  [
    "01KZHX3E00XEZ1B6V24PDXE4KM",
    "Priyanka Nair",
    "Surveyor",
    "Bristol",
    "GB",
    "GB-ENG",
    "priyankanair@recipher.co.uk",
    "2022-05-16",
  ],
  [
    "01M0BN2M0072S4QVJJT8WKRHAD",
    "Lena Hoffmann",
    "Carpenter",
    "Berlin",
    "DE",
    "DE-BE",
    "lenahoffmann@recipher.co.uk",
    "2020-02-03",
  ],
  [
    "01M15D1T00RE78Y286YMW861PQ",
    "Jonas Weber",
    "Electrician",
    "Munich",
    "DE",
    "DE-BY",
    "jonasweber@recipher.co.uk",
    "2018-08-01",
  ],
  [
    "01M1Z51000F41G34AYVTFAXKBN",
    "Erik Lindqvist",
    "Carpenter",
    "Stockholm",
    "SE",
    "SE-AB",
    "eriklindqvist@recipher.co.uk",
    "2021-09-06",
  ],
  [
    "01M2RX06001P29TTEPM78M5WCE",
    "Maja Nyström",
    "Surveyor",
    "Gothenburg",
    "SE",
    "SE-O",
    "majanystrom@recipher.co.uk",
    "2022-03-07",
  ],
  [
    "01M3JMZC0067A3XPZ2BB7X80RT",
    "Marcus Johnson",
    "Site supervisor",
    "Chicago",
    "US",
    "US-IL",
    "marcusjohnson@recipher.co.uk",
    "2020-06-15",
  ],
  [
    "01M4CCYJ00XC6TC5GDVZEJGCHW",
    "Ashley Nguyen",
    "Apprentice",
    "Austin",
    "US",
    "US-TX",
    "ashleynguyen@recipher.co.uk",
    "2023-04-03",
  ],
].map(([id, name, role, location, country, region, email, startDate]) => ({
  id,
  name,
  role,
  status: "Active",
  location,
  country,
  region,
  email,
  startDate,
  serviceDate: null,
  leavingDate: null,
  accountId: cobalt,
  payGroupId: null,
}));

const bob = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const one = (id: string) =>
  owner
    .selectFrom("workers")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The Events in the outbox, oldest first. */
const outbox = () =>
  owner
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();

/** Every Change in the Worker's History, newest first. */
const history = async (id: string) =>
  (await readHistory(owner, { record: "worker", id, size: 100 })).changes;

/** The `added` Change by System a fresh seed gives Sanne. */
const sanneAdded = {
  id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
  kind: "added",
  version: 1,
  by: SYSTEM,
  at: expect.any(Date),
  before: null,
  after: {
    name: "Sanne Visser",
    role: "Site supervisor",
    status: "Active",
    location: "Utrecht",
    country: "NL",
    region: "NL-UT",
    email: "sannevisser@recipher.co.uk",
    startDate: "2021-03-15",
    serviceDate: null,
    leavingDate: null,
    accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
    payGroupId: null,
    archived: false,
  },
};

/**
 * Puts Sanne back exactly as seeded, her History with her, and empties the
 * outbox.
 */
afterEach(async () => {
  await removeNotes(owner, sanne.id);
  await owner
    .deleteFrom("history")
    .where("recordKind", "=", "worker")
    .where("recordId", "=", sanne.id)
    .execute();
  await owner.deleteFrom("workers").where("id", "=", sanne.id).execute();
  await runSeed(owner, localSeed);
  await owner.deleteFrom("outbox").execute();
});

const everyone = () =>
  owner.selectFrom("workers").selectAll().orderBy("id").execute();

describe("Worker's seed", () => {
  it("holds today's Workers, authored by System at 2026-01-01", async () => {
    const workers = await everyone();

    expect(workers).toHaveLength(72);
    expect(workers[0]).toEqual(sanne);
    expect(workers.at(-1)).toMatchObject({
      id: "01MBM4Q800JFHMYB9R1R7TX986",
      name: "Wyatt Collins",
      country: "US",
    });
    for (const worker of workers) {
      expect(worker).toMatchObject({
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      });
    }
  });

  it("keeps the original Workers' ids", async () => {
    const ids = (await everyone()).map((worker) => worker.id);

    expect(ids).toEqual(
      expect.arrayContaining([
        "01KE5Q8600QHD3G5NVDNREMKPT",
        "01KEDEEB00QN9NMTWKHRHS5RQ9",
        "01KEN5MG00JT6C9RPDZ898H13J",
        "01KEWWTN000RMEAVBM6D9MP0P7",
        "01KF4M0T00691G39BZTM87XE93",
        "01KFCB6Z00P9WYQPCBDYCNY8PJ",
        "01KFM2D400AGV8W5RHVXCPFA91",
        "01KFVSK900D2X72RNEB6CCWT4Q",
        "01KG3GSE00C070YDQQ7Z21VMTR",
        "01KGB7ZK00RNAE14MTFYBH4GX5",
        "01KGJZ5R002GTBMH8JMEDVCW5B",
        "01KGTPBX000HKZ0MSA7EGMGBZ3",
      ]),
    );
  });

  it("spreads the Workers around the world, 1 to 4 to a country, but 6 in the United Kingdom and in the United States", async () => {
    const countries = (await everyone()).map((worker) => worker.country);
    const perCountry = count(countries);
    const perRegion = count(countries.map(regionOf));

    for (const [country, workers] of perCountry) {
      expect(workers, country).toBeLessThanOrEqual(
        ["GB", "US"].includes(country) ? 6 : 4,
      );
    }
    expect([...perRegion.keys()].sort()).toEqual(Object.keys(regions).sort());
    for (const [region, workers] of perRegion) {
      expect(workers, region).toBeGreaterThanOrEqual(6);
    }
  });

  it("gives every Worker a unique email at recipher.co.uk, made from their name", async () => {
    const workers = await everyone();
    const emails = workers.map((worker) => worker.email);

    for (const email of emails) {
      expect(email).toMatch(/^[a-z]+@recipher\.co\.uk$/);
    }
    expect(new Set(emails).size).toBe(emails.length);

    // Their name, lower case, letters only, accents dropped.
    const emailOf = (name: string) =>
      workers.find((worker) => worker.name === name)?.email;
    expect(emailOf("Sanne Visser")).toBe("sannevisser@recipher.co.uk");
    expect(emailOf("Luka Kovačević")).toBe("lukakovacevic@recipher.co.uk");
    expect(emailOf("Guðrún Sigurðardóttir")).toBe(
      "gudrunsigurdardottir@recipher.co.uk",
    );
    expect(emailOf("Nguyễn Thị Lan")).toBe("nguyenthilan@recipher.co.uk");
  });

  it("assigns 63 Workers to Account's seeded Accounts, at least 5 to each", async () => {
    const workers = await everyone();
    const assigned = workers.flatMap((worker) =>
      worker.accountId ? [worker.accountId] : [],
    );
    // Acme's, Brightside's and Harbour's Workers in GB, IE and PT, where
    // Entities seeds Legal Entities, and Cobalt's nine for Time's parental
    // leave, Evergreen's five for its Steps and Leave years, and Dunmore's,
    // Fairway's and Granite's four for its Region Policies.
    const extra = new Map([
      ["Acme Construction", 2],
      ["Brightside Homes", 1],
      ["Cobalt Facilities", 9],
      ["Dunmore Estates", 2],
      ["Evergreen Maintenance", 5],
      ["Fairway Lettings", 1],
      ["Granite & Co", 1],
      ["Harbour Property Group", 2],
    ]);

    expect(assigned).toHaveLength(63);
    expect([...count(assigned)].sort()).toEqual(
      accounts.map(({ id, name }) => [id, 5 + (extra.get(name) ?? 0)]).sort(),
    );
  });

  it("gives two Workers a Leaving date, one gone and one to come, and three a Start date in 2026, for Time", async () => {
    const workers = await everyone();
    const dated = (worker: Selectable<Workers>) => [
      worker.name,
      worker.startDate,
      worker.leavingDate,
    ];

    expect(
      workers.filter(({ leavingDate }) => leavingDate !== null).map(dated),
    ).toEqual([
      ["Kenji Watanabe", "2019-09-02", "2027-03-31"],
      ["José Alvarado", "2018-08-20", "2026-03-31"],
    ]);
    expect(
      workers
        .filter(({ startDate }) => startDate.startsWith("2026-"))
        .map(dated),
    ).toEqual([
      ["Moussa Ndiaye", "2026-04-13", null],
      ["Yui Nakamura", "2026-06-01", null],
      ["Lukas Gruber", "2026-02-02", null],
    ]);
  });

  it("seeds four Workers in the United States for Time's Region Policies, three in California and one with no Region", async () => {
    expect(
      (await everyone())
        .slice(-4)
        .map(({ name, country, region, accountId }) => [
          name,
          country,
          region,
          accounts.find(({ id }) => id === accountId)?.name,
        ]),
    ).toEqual([
      ["Elena Vargas", "US", "US-CA", "Dunmore Estates"],
      ["Tyler Brooks", "US", "US-CA", "Fairway Lettings"],
      ["Naomi Clarke", "US", "US-CA", "Granite & Co"],
      ["Wyatt Collins", "US", null, "Dunmore Estates"],
    ]);
  });

  it("seeds five Workers on Evergreen Maintenance for Time's Steps and Leave years by the Start date, two of them the only Workers with a Service date", async () => {
    const workers = await everyone();
    const dated = (worker: Selectable<Workers>) => [
      worker.id,
      worker.name,
      worker.startDate,
      worker.serviceDate,
    ];

    expect(workers.slice(-9, -4).map(dated)).toEqual([
      ["01M564XR00D781R8C5K2YGSVFP", "Kim Min-jun", "2023-05-08", null],
      [
        "01M5ZWWY000Z37ZN059GPKQTMT",
        "Park Seo-yeon",
        "2021-04-05",
        "2004-11-01",
      ],
      ["01M6SMW40093PDDNWFM36NAH0D", "Yui Nakamura", "2026-06-01", null],
      [
        "01M7KCVA009S6233ZMFB22784T",
        "Lukas Gruber",
        "2026-02-02",
        "2001-10-15",
      ],
      ["01M8D4TG0020AYCEJZK2BECW1H", "Lee Ji-woo", "2022-09-01", null],
    ]);
    expect(workers.filter(({ serviceDate }) => serviceDate !== null)).toEqual([
      expect.objectContaining({ name: "Park Seo-yeon" }),
      expect.objectContaining({ name: "Lukas Gruber" }),
    ]);
  });

  it("seeds nine Workers on Cobalt Facilities for Time's parental leave, all Active with no Leaving date", async () => {
    const workers = await everyone();

    expect(
      workers.filter(({ id }) =>
        parentalLeaveWorkers.some((worker) => worker.id === id),
      ),
    ).toEqual(
      parentalLeaveWorkers.map((worker) =>
        expect.objectContaining({ ...worker, archived: false }),
      ),
    );
  });

  it("is empty of Events when freshly seeded", async () => {
    expect(await outbox()).toEqual([]);
  });

  it("leaves every row as it is, and announces nothing, when nothing changed", async () => {
    const before = await everyone();

    await runSeed(owner, seed);

    expect(await everyone()).toEqual(before);
    expect(await outbox()).toEqual([]);
  });

  it("puts a changed seeded row back as a change by System, and announces it", async () => {
    await owner
      .updateTable("workers")
      .set({
        name: "Sanne Smith",
        accountId: null,
        version: 3,
        createdAt: new Date("2026-02-01T00:00:00Z"),
        createdBy: bob,
        updatedAt: new Date("2026-02-01T00:00:00Z"),
        updatedBy: bob,
      })
      .where("id", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    const reseeded = await one(sanne.id);
    expect(reseeded).toEqual({
      ...sanne,
      version: 4,
      updatedAt: expect.any(Date),
    });
    expect(reseeded.updatedAt.getTime()).toBeGreaterThan(seededAt.getTime());
    expect(await outbox()).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: {
          id: expect.any(String),
          by: SYSTEM,
          worker: {
            id: sanne.id,
            name: "Sanne Visser",
            role: "Site supervisor",
            status: "Active",
            location: "Utrecht",
            country: "NL",
            region: "NL-UT",
            email: "sannevisser@recipher.co.uk",
            startDate: "2021-03-15",
            serviceDate: null,
            leavingDate: null,
            accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
            payGroupId: null,
            archived: false,
            version: 4,
            updatedAt: reseeded.updatedAt.toISOString(),
            updatedBy: SYSTEM,
          },
          before: { name: "Sanne Smith", accountId: null },
        },
      },
    ]);
  });

  it("records putting a changed seeded row back as one `edited` Change by System, holding only the fields it put back", async () => {
    await owner
      .updateTable("workers")
      .set({ name: "Sanne Smith", accountId: null, version: 3 })
      .where("id", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await history(sanne.id)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "edited",
        version: 4,
        by: SYSTEM,
        at: expect.any(Date),
        before: { name: "Sanne Smith", accountId: null },
        after: {
          name: "Sanne Visser",
          accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
        },
      },
      sanneAdded,
    ]);
  });

  it("un-Archives an Archived seeded row, and announces it restored", async () => {
    await owner
      .updateTable("workers")
      .set({ archived: true, version: 2, updatedBy: bob })
      .where("id", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(sanne.id)).toEqual({
      ...sanne,
      version: 3,
      updatedAt: expect.any(Date),
    });
    expect(await outbox()).toEqual([
      expect.objectContaining({
        detailType: "Worker restored",
        detail: expect.objectContaining({
          by: SYSTEM,
          worker: expect.objectContaining({ archived: false, version: 3 }),
          before: { archived: true },
        }),
      }),
    ]);
  });

  it("leaves a row whose only differences are its audit columns alone", async () => {
    const touched = {
      version: 5,
      createdAt: new Date("2026-02-01T00:00:00Z"),
      createdBy: bob,
      updatedAt: new Date("2026-03-01T00:00:00Z"),
      updatedBy: bob,
    };
    await owner
      .updateTable("workers")
      .set(touched)
      .where("id", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(sanne.id)).toEqual({ ...sanne, ...touched });
    expect(await outbox()).toEqual([]);
  });

  it("puts back a missing seeded row at version 1, announcing nothing", async () => {
    // Its Notes first: each needs its Worker, and the table refuses it.
    await removeNotes(owner, sanne.id);
    await owner.deleteFrom("workers").where("id", "=", sanne.id).execute();
    await owner
      .deleteFrom("history")
      .where("recordKind", "=", "worker")
      .where("recordId", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await one(sanne.id)).toEqual(sanne);
    expect(await outbox()).toEqual([]);
  });

  it("records putting back a missing seeded row as one `added` Change by System, holding every field", async () => {
    // Its Notes first: each needs its Worker, and the table refuses it.
    await removeNotes(owner, sanne.id);
    await owner.deleteFrom("workers").where("id", "=", sanne.id).execute();
    await owner
      .deleteFrom("history")
      .where("recordKind", "=", "worker")
      .where("recordId", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await history(sanne.id)).toEqual([sanneAdded]);
  });

  it("starts every seeded Worker's History with one `added` Change by System", async () => {
    const workers = await everyone();

    for (const { id } of workers) {
      expect(await history(id), id).toEqual([
        expect.objectContaining({ kind: "added", version: 1, by: SYSTEM }),
      ]);
    }
    expect(await history(sanne.id)).toEqual([sanneAdded]);
  });

  it("records un-Archiving an Archived seeded row as one `restored` Change by System", async () => {
    await owner
      .updateTable("workers")
      .set({ archived: true, version: 2 })
      .where("id", "=", sanne.id)
      .execute();

    await runSeed(owner, seed);

    expect(await history(sanne.id)).toEqual([
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: SYSTEM,
        before: { archived: true },
        after: { archived: false },
      }),
      sanneAdded,
    ]);
  });

  it("records no Change for a reseed that changes nothing", async () => {
    await owner
      .updateTable("workers")
      .set({ version: 5, updatedBy: bob })
      .where("id", "=", sanne.id)
      .execute();
    const changes = () =>
      owner.selectFrom("history").selectAll().orderBy("id").execute();
    const before = await changes();

    await runSeed(owner, seed);

    expect(await changes()).toEqual(before);
    expect(await history(sanne.id)).toEqual([sanneAdded]);
  });

  it("records no Change for a reseed that fails", async () => {
    await owner
      .updateTable("workers")
      .set({ name: "Sanne Smith", version: 3 })
      .where("id", "=", sanne.id)
      .execute();

    await expect(
      runSeed(owner, async (trx) => {
        await seed(trx);
        throw new Error("The seed failed");
      }),
    ).rejects.toThrow("The seed failed");

    expect(await history(sanne.id)).toEqual([sanneAdded]);
    expect(await one(sanne.id)).toMatchObject({
      name: "Sanne Smith",
      version: 3,
    });
  });
});

describe("Worker's seeded Copy of Accounts", () => {
  const copies = () =>
    owner.selectFrom("accountCopies").selectAll().orderBy("id").execute();

  it("holds every Account Account seeds, at version 1", async () => {
    const held = await copies();

    expect(held).toHaveLength(8);
    expect(held[0]).toEqual({
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Construction",
      country: "GB",
      region: "GB-ENG",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: ["paulagrant@recipher.co.uk", "wendycole@recipher.co.uk"],
      archived: false,
      version: 1,
    });
    expect(held.slice(1)).toEqual(
      accounts
        .filter(({ id }) => id !== "01KH2DJ200SHCYE5YWRWCEN6CD")
        .map(({ id, name, country, region, ownerEmail }) => ({
          id,
          name,
          country,
          region,
          ownerEmail,
          memberEmails: [],
          archived: false,
          version: 1,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  });

  it("never rolls back an Account that Events have moved on", async () => {
    const moved = {
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Demolition",
      country: "FR",
      region: null,
      ownerEmail: "tomhughes@recipher.co.uk",
      memberEmails: [],
      archived: true,
      version: 4,
    };
    await owner
      .updateTable("accountCopies")
      .set(moved)
      .where("id", "=", moved.id)
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("accountCopies")
        .selectAll()
        .where("id", "=", moved.id)
        .executeTakeFirst(),
    ).toEqual(moved);
  });

  it("puts back a seeded Account missing from the Copy", async () => {
    await owner
      .deleteFrom("accountCopies")
      .where("id", "=", "01KJRFX500SHZX7MWT5JRFK92V")
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("accountCopies")
        .selectAll()
        .where("id", "=", "01KJRFX500SHZX7MWT5JRFK92V")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KJRFX500SHZX7MWT5JRFK92V",
      name: "Harbour Property Group",
      country: "BR",
      region: "BR-SP",
      ownerEmail: "robertfugui@recipher.co.uk",
      memberEmails: [],
      archived: false,
      version: 1,
    });
  });
});

describe("Worker's seeded Copies of Entities' Legal Entities and Pay groups", () => {
  const legalEntities = () =>
    owner.selectFrom("legalEntityCopies").selectAll().orderBy("id").execute();
  const payGroups = () =>
    owner.selectFrom("payGroupCopies").selectAll().orderBy("id").execute();
  const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

  it("holds Entities' 12 seeded Legal Entities, 2 of them Internal, at version 1 and none Archived", async () => {
    const held = await legalEntities();

    expect(held).toHaveLength(12);
    expect(held.filter(({ accountId }) => accountId === null)).toEqual([
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
        legalName: "Recipher Ltd",
        country: "GB",
        accountId: null,
        archived: false,
        version: 1,
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9XYZA2",
        legalName: "Recipher B.V.",
        country: "NL",
        accountId: null,
        archived: false,
        version: 1,
      },
    ]);
    expect(held).toContainEqual({
      id: "01KJ8S8JD20R3NM8C9GS2AZFK5",
      legalName: "Acme Construction Ireland Ltd",
      country: "IE",
      accountId: acme,
      archived: false,
      version: 1,
    });
    expect(held.filter(({ accountId }) => accountId === acme)).toHaveLength(3);
  });

  it("holds Entities' 15 seeded Pay groups, each of a seeded Legal Entity, at version 1 and none Archived", async () => {
    const held = await payGroups();
    const legalEntityIds = (await legalEntities()).map(({ id }) => id);

    expect(held).toHaveLength(15);
    expect(held[1]).toEqual({
      id: "01KJ4M8Z2B3W5Q6R7T8V9PG002",
      name: "Weekly hourly",
      legalEntityId: "01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
      archived: false,
      version: 1,
    });
    for (const payGroup of held) {
      expect(legalEntityIds).toContain(payGroup.legalEntityId);
      expect(payGroup).toMatchObject({ archived: false, version: 1 });
    }
  });

  it("never rolls back a Pay group or Legal Entity that Events have moved on", async () => {
    const [legalEntity] = await legalEntities();
    const [payGroup] = await payGroups();
    const movedLegalEntity = {
      ...legalEntity,
      country: "IE",
      archived: true,
      version: 3,
    };
    const movedPayGroup = { ...payGroup, name: "Renamed", version: 2 };
    await owner
      .updateTable("legalEntityCopies")
      .set(movedLegalEntity)
      .where("id", "=", legalEntity.id)
      .execute();
    await owner
      .updateTable("payGroupCopies")
      .set(movedPayGroup)
      .where("id", "=", payGroup.id)
      .execute();

    await runSeed(owner, localSeed);

    expect(await legalEntities()).toContainEqual(movedLegalEntity);
    expect(await payGroups()).toContainEqual(movedPayGroup);
  });

  it("are left out of a deployed stage's seed, which Entities' announce fills instead", async () => {
    await owner.deleteFrom("payGroupCopies").execute();
    await owner.deleteFrom("legalEntityCopies").execute();

    await runSeed(owner, seed);

    expect(await legalEntities()).toEqual([]);
    expect(await payGroups()).toEqual([]);
  });
});

describe("Worker's seeded Notes", () => {
  const data = createWorkerData(owner, SYSTEM, memoryPublisher(), fakeWriter());
  const notesOn = async (id: string) =>
    (await data.listNotes(id, { size: 100 })).notes;

  it("gives each Worker with an Account a few Notes by its Owner, newest first", async () => {
    for (const { id, accountId } of await everyone()) {
      const notes = await notesOn(id);
      const account = accounts.find((account) => account.id === accountId);
      if (!account) {
        expect(notes).toEqual([]);
        continue;
      }
      expect(notes.length).toBeGreaterThanOrEqual(2);
      for (const note of notes) {
        expect(note.text.trim()).not.toBe("");
        expect(note.by.email).toBe(account.ownerEmail);
      }
      const times = notes.map((note) => note.at.getTime());
      expect(times).toEqual([...times].sort((a, b) => b - a));
    }
  });

  it("adds them once: a reseed adds no more, and leaves one added since alone", async () => {
    const before = await notesOn(sanne.id);
    await data.addNote(sanne.id, { text: "Since the seed." });

    await runSeed(owner, seed);

    expect(await notesOn(sanne.id)).toEqual([
      expect.objectContaining({ text: "Since the seed." }),
      ...before,
    ]);
  });

  it("announces nothing for them", async () => {
    await runSeed(owner, seed);

    expect(await outbox()).toEqual([]);
  });
});
