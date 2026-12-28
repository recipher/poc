// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountAnnouncedEvent,
  AccountDetailType,
  AccountEvent,
  AccountRecord,
  CountryYearSnapshotDetail,
  CountryYearSnapshotEvent,
  LegalEntityEvent,
  WorkingWeekAnnouncedEvent,
  WorkingWeekEvent,
  WorkingWeekRecord,
} from "@poc/events";
import { listCache } from "@poc/fga/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../test/receive.ts";

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/** An Account Entities' seed doesn't hold. */
const lumen: AccountRecord = {
  id: "01KH00000000000000000000A1",
  name: "Lumen Facilities",
  ownerEmail: "priyashah@recipher.co.uk",
  country: "GB",
  plan: "Team",
  status: "Active",
  customerSince: "2021-03-14",
  seats: 3,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
/** A hand-made Account Event, as Account publishes it. */
function event(
  detailType: AccountDetailType | AccountAnnouncedEvent["detailType"],
  account: Partial<AccountRecord> = {},
): AccountEvent | AccountAnnouncedEvent {
  events += 1;
  return {
    source: "poc.account",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      account: { ...lumen, ...account },
    },
  };
}

const copyOf = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Account's Events into Entities' Copy of Accounts", () => {
  it("adds an Account it hasn't seen, keeping only what Entities shows", async () => {
    await receive(db, event("Account added"));

    expect(await copyOf(lumen.id)).toEqual({
      id: lumen.id,
      name: "Lumen Facilities",
      country: "GB",
      archived: false,
      version: 1,
      closures: [],
      workedHolidays: [],
    });
  });

  it("applies a rename at a higher version", async () => {
    const id = "01KH00000000000000000000A2";
    await receive(db, event("Account added", { id }));

    await receive(
      db,
      event("Account changed", {
        id,
        name: "Lumen Estates",
        country: "FR",
        version: 2,
      }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Lumen Estates",
      country: "FR",
      archived: false,
      version: 2,
      closures: [],
      workedHolidays: [],
    });
  });

  it("keeps an Archived Account, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000A3";
    await receive(db, event("Account added", { id }));

    await receive(
      db,
      event("Account archived", { id, archived: true, version: 2 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      event("Account restored", { id, archived: false, version: 3 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: false, version: 3 });
  });

  it("ignores an older version arriving after a newer one", async () => {
    const id = "01KH00000000000000000000A4";
    await receive(
      db,
      event("Account changed", { id, name: "Lumen Two", version: 2 }),
    );

    await receive(db, event("Account added", { id, version: 1 }));

    expect(await copyOf(id)).toMatchObject({
      name: "Lumen Two",
      version: 2,
    });
  });

  it("changes nothing for a repeat of the version it holds", async () => {
    const id = "01KH00000000000000000000A5";
    await receive(
      db,
      event("Account archived", { id, archived: true, version: 3 }),
    );

    await receive(
      db,
      event("Account archived", {
        id,
        name: "Something else",
        archived: false,
        version: 3,
      }),
    );

    expect(await copyOf(id)).toMatchObject({
      name: "Lumen Facilities",
      archived: true,
      version: 3,
    });
  });

  it("adds an Account announced that it hasn't seen, as npm run announce fills the Copy", async () => {
    const id = "01KH00000000000000000000A6";

    await receive(
      db,
      event("Account announced", { id, archived: true, version: 4 }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Lumen Facilities",
      country: "GB",
      archived: true,
      version: 4,
      closures: [],
      workedHolidays: [],
    });
  });

  it("changes nothing for an Account announced again, or at an older version", async () => {
    const id = "01KH00000000000000000000A7";
    await receive(
      db,
      event("Account changed", { id, name: "Lumen Seven", version: 5 }),
    );

    await receive(db, event("Account announced", { id, version: 5 }));
    await receive(db, event("Account announced", { id, version: 4 }));

    expect(await copyOf(id)).toMatchObject({
      name: "Lumen Seven",
      version: 5,
    });
  });

  it("updates a seeded Account's Copy, as the e2e setup Archives one", async () => {
    const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";

    await receive(
      db,
      event("Account archived", {
        id: cobalt,
        name: "Cobalt Facilities",
        country: "DE",
        archived: true,
        version: 2,
      }),
    );

    expect(await copyOf(cobalt)).toEqual({
      id: cobalt,
      name: "Cobalt Facilities",
      country: "DE",
      archived: true,
      version: 2,
      closures: [],
      workedHolidays: [],
    });
  });

  it("keeps the Account's Closures and Worked Holidays an Event carries", async () => {
    const id = "01KH00000000000000000000A9";

    await receive(
      db,
      event("Account changed", {
        id,
        version: 2,
        closures: [
          { date: "2026-12-24", name: "Christmas Eve" },
          { date: "2026-12-31", name: null },
        ],
        workedHolidays: [{ date: "2026-08-31" }],
      }),
    );

    expect(await copyOf(id)).toMatchObject({
      closures: [
        { date: "2026-12-24", name: "Christmas Eve" },
        { date: "2026-12-31", name: null },
      ],
      workedHolidays: ["2026-08-31"],
    });
  });

  it("empties them for a newer Event without them, as one from before Accounts had them", async () => {
    const id = "01KH00000000000000000AB0";
    await receive(
      db,
      event("Account changed", {
        id,
        version: 2,
        closures: [{ date: "2026-12-24", name: null }],
        workedHolidays: [{ date: "2026-08-31" }],
      }),
    );

    await receive(db, event("Account announced", { id, version: 3 }));

    expect(await copyOf(id)).toMatchObject({
      version: 3,
      closures: [],
      workedHolidays: [],
    });
  });

  it("keeps them through an older Event without them", async () => {
    const id = "01KH00000000000000000AB1";
    await receive(
      db,
      event("Account changed", {
        id,
        version: 2,
        closures: [{ date: "2026-12-24", name: null }],
      }),
    );

    await receive(db, event("Account added", { id, version: 1 }));

    expect(await copyOf(id)).toMatchObject({
      closures: [{ date: "2026-12-24", name: null }],
    });
  });

  it("ignores Events from any App but Account", async () => {
    const id = "01KH00000000000000000000A8";
    const own: LegalEntityEvent = {
      source: "poc.entities",
      detailType: "Legal Entity added",
      detail: {
        id: "01KH0000000000000000000EL1",
        by,
        legalEntity: {
          id,
          legalName: "Lumen Ltd",
          country: "GB",
          registrationNumber: null,
          accountId: null,
          archived: false,
          version: 1,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    };

    await receive(db, own);

    expect(await copyOf(id)).toBeUndefined();
  });
});

describe("clearing the cached Legal Entities lists on Account's Events", () => {
  const cache = listCache(db);
  const fetched = new Date("2026-12-05T10:00:00.000Z");
  const key = (email: string) => ({
    email,
    relation: "can_view_legal_entities",
    type: "account",
  });
  const cached = async (...emails: string[]) => {
    for (const email of emails) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
    }
  };
  const fetchedAt = async (email: string) =>
    (await cache.get(key(email)))?.fetchedAt;

  it("clears the lists of the Owner and members before and after", async () => {
    await cached(
      "old@owner.test",
      "new@owner.test",
      "gone@owner.test",
      "kept@owner.test",
      "added@owner.test",
      "bystander@owner.test",
    );
    const changed = event("Account changed", {
      id: "01KH00000000000000000000C1",
      ownerEmail: "New@Owner.test",
      members: [
        { email: "kept@owner.test", roles: ["payroll_manager"] },
        { email: "added@owner.test", roles: ["payroll_manager"] },
      ],
    }) as AccountEvent;
    changed.detail.before = {
      ownerEmail: "old@owner.test",
      members: [
        { email: "gone@owner.test", roles: ["payroll_manager"] },
        { email: "kept@owner.test", roles: ["workforce_manager"] },
      ],
    };

    await receive(db, changed);

    for (const email of [
      "old@owner.test",
      "new@owner.test",
      "gone@owner.test",
      "kept@owner.test",
      "added@owner.test",
    ]) {
      expect(await fetchedAt(email)).toEqual(new Date(0));
    }
    expect(await fetchedAt("bystander@owner.test")).toEqual(fetched);
  });

  it("clears the Owner's and members' lists for an Event from before Accounts had members", async () => {
    await cached("owner@before.test", "bystander@before.test");

    await receive(
      db,
      event("Account changed", {
        id: "01KH00000000000000000000C2",
        ownerEmail: "owner@before.test",
      }),
    );

    expect(await fetchedAt("owner@before.test")).toEqual(new Date(0));
    expect(await fetchedAt("bystander@before.test")).toEqual(fetched);
  });
});

/** A hand-made Country-year snapshot, as Holidays announces it. */
function snapshot(
  detailType: CountryYearSnapshotEvent["detailType"],
  detail: Omit<CountryYearSnapshotDetail, "id">,
): CountryYearSnapshotEvent {
  events += 1;
  return {
    source: "poc.holidays",
    detailType,
    detail: {
      id: `01KH0000000000000000000H${String(events).padStart(2, "0")}`,
      ...detail,
    },
  };
}

const christmas = { name: "Christmas Day", date: "2031-12-25", regions: [] };
const standrews = {
  name: "Saint Andrew's Day",
  date: "2031-11-30",
  observed: "2031-12-01",
  regions: ["GB-SCT"],
};

const countryYear = (country: string, year: number) =>
  db
    .selectFrom("holidayCountryYears")
    .select(["country", "year", "version", "holidays"])
    .where("country", "=", country)
    .where("year", "=", year)
    .executeTakeFirst();

describe("receiving Holidays' snapshots into Entities' Copy of Holidays", () => {
  it("holds a Country-year it hasn't seen, with its Holidays", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "GB",
        year: 2031,
        version: 1,
        holidays: [christmas, standrews],
      }),
    );

    expect(await countryYear("GB", 2031)).toEqual({
      country: "GB",
      year: 2031,
      version: 1,
      holidays: [christmas, standrews],
    });
  });

  it("replaces a Country-year with a newer snapshot of it, Holidays announced too", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "IE",
        year: 2031,
        version: 1,
        holidays: [christmas, standrews],
      }),
    );

    await receive(
      db,
      snapshot("Holidays announced", {
        country: "IE",
        year: 2031,
        version: 2,
        holidays: [christmas],
      }),
    );

    expect(await countryYear("IE", 2031)).toEqual({
      country: "IE",
      year: 2031,
      version: 2,
      holidays: [christmas],
    });
  });

  it("ignores an older snapshot arriving after a newer one, or a repeat of the one it holds", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "NL",
        year: 2031,
        version: 3,
        holidays: [christmas],
      }),
    );

    await receive(
      db,
      snapshot("Holidays changed", {
        country: "NL",
        year: 2031,
        version: 2,
        holidays: [standrews],
      }),
    );
    await receive(
      db,
      snapshot("Holidays announced", {
        country: "NL",
        year: 2031,
        version: 3,
        holidays: [],
      }),
    );

    expect(await countryYear("NL", 2031)).toMatchObject({
      version: 3,
      holidays: [christmas],
    });
  });

  it("holds a Country-year whose snapshot has no Holidays, as the purge leaves one", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "DE",
        year: 2031,
        version: 1,
        holidays: [christmas],
      }),
    );

    await receive(
      db,
      snapshot("Holidays changed", {
        country: "DE",
        year: 2031,
        version: 2,
        holidays: [],
      }),
    );

    expect(await countryYear("DE", 2031)).toEqual({
      country: "DE",
      year: 2031,
      version: 2,
      holidays: [],
    });
  });

  it("keeps each year of a Country apart", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "JP",
        year: 2031,
        version: 1,
        holidays: [christmas],
      }),
    );
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "JP",
        year: 2032,
        version: 1,
        holidays: [],
      }),
    );

    expect(await countryYear("JP", 2031)).toMatchObject({
      holidays: [christmas],
    });
    expect(await countryYear("JP", 2032)).toMatchObject({ holidays: [] });
  });
});

/** A hand-made Working week Event, as Holidays announces it (ADR 0122). */
function workingWeekEvent(
  detailType: (WorkingWeekEvent | WorkingWeekAnnouncedEvent)["detailType"],
  workingWeek: Pick<WorkingWeekRecord, "country" | "days" | "version"> &
    Partial<WorkingWeekRecord>,
  source: WorkingWeekEvent["source"] = "poc.holidays",
): WorkingWeekEvent | WorkingWeekAnnouncedEvent {
  events += 1;
  return {
    source,
    detailType,
    detail: {
      id: `01KH0000000000000000000W${String(events).padStart(2, "0")}`,
      by,
      workingWeek: {
        id: "01KH00000000000000000000WW",
        removed: false,
        updatedAt: "2026-12-28T10:00:00.000Z",
        updatedBy: by,
        ...workingWeek,
      },
    },
  };
}

const workingWeekOf = (country: string) =>
  db
    .selectFrom("workingWeekCopies")
    .select(["days", "removed", "version"])
    .where("country", "=", country as Country)
    .executeTakeFirst();

describe("receiving Holidays' Working weeks into Entities' Copy of them", () => {
  it("replaces a Country held at version 0 with Holidays' version 1", async () => {
    expect(await workingWeekOf("SA")).toEqual({
      days: [1, 2, 3, 4, 7],
      removed: false,
      version: 0,
    });

    await receive(
      db,
      workingWeekEvent("Working week announced", {
        country: "SA",
        days: [1, 2, 3, 4, 5],
        version: 1,
      }),
    );

    expect(await workingWeekOf("SA")).toEqual({
      days: [1, 2, 3, 4, 5],
      removed: false,
      version: 1,
    });
    // One not yet announced keeps its own.
    expect(await workingWeekOf("NP")).toEqual({
      days: [1, 2, 3, 4, 5, 7],
      removed: false,
      version: 0,
    });
  });

  it("holds a Country it hasn't seen, then its changes and its removal", async () => {
    await receive(
      db,
      workingWeekEvent("Working week added", {
        country: "FR",
        days: [1, 2, 3, 4, 5],
        version: 1,
      }),
    );
    await receive(
      db,
      workingWeekEvent("Working week changed", {
        country: "FR",
        days: [1, 2, 3, 4],
        version: 2,
      }),
    );
    expect(await workingWeekOf("FR")).toEqual({
      days: [1, 2, 3, 4],
      removed: false,
      version: 2,
    });

    await receive(
      db,
      workingWeekEvent("Working week changed", {
        country: "FR",
        days: [1, 2, 3, 4, 5],
        removed: true,
        version: 3,
      }),
    );
    expect(await workingWeekOf("FR")).toMatchObject({
      removed: true,
      version: 3,
    });
  });

  it("ignores an older Event arriving late, or a repeat of the one it holds", async () => {
    await receive(
      db,
      workingWeekEvent("Working week changed", {
        country: "QA",
        days: [1, 2, 3],
        version: 3,
      }),
    );

    for (const version of [2, 3]) {
      await receive(
        db,
        workingWeekEvent("Working week changed", {
          country: "QA",
          days: [6, 7],
          version,
        }),
      );
    }

    expect(await workingWeekOf("QA")).toEqual({
      days: [1, 2, 3],
      removed: false,
      version: 3,
    });
  });

  it("ignores Entities' own, whose versions aren't Holidays'", async () => {
    await receive(
      db,
      workingWeekEvent(
        "Working week changed",
        { country: "OM", days: [6, 7], version: 9 },
        "poc.entities",
      ),
    );

    expect(await workingWeekOf("OM")).toEqual({
      days: [1, 2, 3, 4, 7],
      removed: false,
      version: 0,
    });
  });
});
