// @vitest-environment node
import { readdirSync } from "node:fs";

import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent, TimeTypeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { countryName, type Country } from "@poc/ui/lib/countries";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { adoptable, typesNamedIn } from "../lib/country-templates/adopting.ts";
import {
  countryTemplates,
  regionTemplates,
  templateFor,
} from "../lib/country-templates/index.ts";
import {
  type CountryTemplate,
  isTemplateTypeKey,
  templateCode,
  templateTypeKeys,
  templateTypes,
} from "../lib/country-templates/template.ts";
import { addDays, isIsoDate } from "../lib/days.ts";
import { earnedBy } from "../lib/balances.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import type { PolicySetup } from "./policies-data.ts";
import { policySetupInput } from "./policy-input.server.ts";
import { receive } from "./receive.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const today = "2026-12-28";

const ready = async (template: CountryTemplate) =>
  adoptable(template, await policies.listTypes(), newId);

function sent(setup: PolicySetup) {
  const read = policySetupInput.safeParse(JSON.stringify(setup));
  if (!read.success) throw read.error;
  return read.data;
}

async function adopted(code: string) {
  const template = templateFor(code)!;
  const { setup } = await ready(template);
  const added = await policies.addPolicyWith(
    {
      country: template.country,
      region: template.region ?? null,
      accountId: null,
    },
    sent(setup),
    today,
  );
  if (!added.ok) throw new Error(`${code}: ${JSON.stringify(added)}`);
  return { setup, policy: added.value };
}

const history = async (id: string) =>
  (await readHistory(db, { record: "policy", id })).changes;

// Each case starts with no Type and no Country Policy.
beforeEach(async () => {
  const owner = await testDb<DB>({ owner: true });
  for (const table of ["policyTypeCountingSince", "policyTypes"] as const) {
    await owner
      .deleteFrom(table)
      .where("policyId", "in", (eb) =>
        eb.selectFrom("policies").select("id").where("country", "is not", null),
      )
      .execute();
  }
  await owner.deleteFrom("policies").where("country", "is not", null).execute();
  publisher.published.length = 0;
});

describe("the list of templates", () => {
  it.each([
    ["countries", countryTemplates],
    ["regions", regionTemplates],
  ])("has every file in %s/, once, named by its code", (folder, listed) => {
    const files = readdirSync(
      new URL(`../lib/country-templates/${folder}/`, import.meta.url),
    ).map((file) => file.replace(/\.ts$/, "").toUpperCase());

    expect(listed.map(templateCode).sort()).toEqual(files.sort());
  });
});

const templates = [...countryTemplates, ...regionTemplates];

describe.each(templates.map((template) => [templateCode(template), template]))(
  "%s's template",
  (code, template) => {
    it("says what it rests on: its version, and sources opened on a date", () => {
      expect(countryName(template.country)).toBeTruthy();
      expect(template.version).toSatisfy(
        (version: number) => Number.isInteger(version) && version >= 1,
      );
      expect(isIsoDate(template.lawAsOf)).toBe(true);
      expect(template.sources.length).toBeGreaterThan(0);
      for (const { url, what, checked } of template.sources) {
        expect(url).toMatch(/^https?:\/\/\S+$/);
        expect(what.trim()).not.toBe("");
        expect(isIsoDate(checked), `${url} has a date checked`).toBe(true);
      }
    });

    it("names only the six Types, and leaves nothing it counts to the layers above", () => {
      const { entries, holidays } = template.setup;
      expect(Object.keys(entries).sort()).toEqual([...templateTypeKeys].sort());
      const set = Object.fromEntries(
        Object.entries(entries).flatMap(([key, entry]) =>
          entry === "none" ? [] : [[key, entry]],
        ),
      );
      for (const key of typesNamedIn({ holidays, entries: set })) {
        expect(isTemplateTypeKey(key) && entries[key], key).toBeTypeOf(
          "object",
        );
      }
      for (const [key, { counting }] of Object.entries(set)) {
        if (counting.per === "none") continue;
        expect(counting.unit, `${key} sets its Unit`).toBeTruthy();
        if (counting.per !== "leaveYear") continue;
        expect(counting.accrual, `${key} sets its Accrual`).toBeTruthy();
        expect(counting.waitingPeriod, `${key} sets one or none`).toBeTruthy();
        if (counting.unit !== "calendarDays") {
          expect(counting.proRate, `${key} says`).toBeTypeOf("boolean");
        }
        if (counting.accrual === "upfront") {
          expect(counting.wholeFirstYear, `${key} says`).toBeTypeOf("boolean");
        }
      }
    });

    it("passes what a saved Policy does, and is adopted as it's written", async () => {
      const { setup, policy } = await adopted(code);

      expect(sent(setup).entries).toEqual(setup.entries);
      expect(policy).toMatchObject({
        country: template.country,
        region: template.region ?? null,
        accountId: null,
        leaveYear: setup.leaveYear,
        holidays: setup.holidays,
        timesheet: setup.timesheet,
        template: { code, version: template.version },
      });
      expect(policy.entries).toEqual(setup.entries);
    });
  },
);

describe("adopting a template", () => {
  it("says which template and version it's from in its Added Change, and adds its Types with their Events", async () => {
    // The first case to adopt may not be this one, so its Types may be there.
    const before = await policies.listTypes();
    const { policy } = await adopted("CL");

    const changes = await history(policy.id);
    expect(changes.at(-1)).toMatchObject({
      kind: "added",
      after: { country: "CL", template: { code: "CL", version: 3 } },
    });
    const types = await policies.listTypes();
    expect(types.map(({ name }) => name)).toEqual(
      expect.arrayContaining(
        Object.values(templateTypes).map(({ name }) => name),
      ),
    );
    expect(
      publisher.published
        .filter(({ detailType }) => detailType === "Type added")
        .map((event) => (event as TimeTypeEvent).detail.type.id)
        .sort(),
    ).toEqual(
      types
        .filter(({ id }) => !before.some((type) => type.id === id))
        .map(({ id }) => id)
        .sort(),
    );
  });

  it("uses a Type of the same name, ignoring case, and adds none it doesn't set", async () => {
    await adopted("CL");
    const annual = (await policies.listTypes()).find(
      ({ name }) => name === "Annual leave",
    )!;
    await policies.renameType(annual.id, "ANNUAL Leave");

    const { setup, policy } = await adopted("DK");

    expect(setup.newTypes).toEqual([]);
    expect(policy.entries).toHaveProperty(annual.id);
    await policies.renameType(annual.id, "Annual leave");
  });

  it("takes a Type added meanwhile under one of its names, rather than fail", async () => {
    const marriage = async () =>
      (await policies.listTypes()).find(
        ({ name }) => name.toLowerCase() === "marriage leave",
      );
    const there = await marriage();
    if (there) await policies.renameType(there.id, "Weddings");
    const { setup } = await ready(templateFor("CL")!);
    const meanwhile = await policies.addType({
      name: "MARRIAGE leave",
      family: "leave",
    });
    if (!meanwhile.ok) throw new Error("The Type was refused");

    const added = await policies.addPolicyWith(
      { country: "CL", region: null, accountId: null },
      sent(setup),
      today,
    );

    expect(added).toMatchObject({ ok: true });
    expect(
      (await policies.policyAt({
        country: "CL",
        region: null,
        accountId: null,
      }))!.entries,
    ).toMatchObject({
      [meanwhile.value.id]: { counting: { per: "occasion", unit: "days" } },
    });
  });

  it("adds no new Type the setup no longer sets", async () => {
    const { setup } = await ready(templateFor("NZ")!);
    const extra = { id: newId(), name: "Unwanted leave", family: "leave" };

    await policies.addPolicyWith(
      { country: "NZ", region: null, accountId: null },
      sent({ ...setup, newTypes: [...setup.newTypes, extra] } as PolicySetup),
      today,
    );

    expect((await policies.listTypes()).map(({ name }) => name)).not.toContain(
      "Unwanted leave",
    );
  });

  it("points out a Type that's Archived, leaving it and what others say of it out", async () => {
    await adopted("DK");
    const sickness = (await policies.listTypes()).find(
      ({ name }) => name === "Sickness",
    )!;
    await policies.setTypeArchived(sickness.id, true, setUpDay);

    const { archived, setup } = await ready(templateFor("DK")!);

    expect(archived).toEqual(["Sickness"]);
    expect(typesNamedIn(setup)).not.toContain(sickness.id);
    await policies.setTypeArchived(sickness.id, false, setUpDay);
  });

  it("leaves an ordinary Policy, which forgets it once removed and added again from nothing", async () => {
    const { policy } = await adopted("NZ");
    for (const typeId of Object.keys(policy.entries)) {
      expect(
        await policies.clearPolicyType(policy.id, typeId, setUpDay),
      ).toMatchObject({
        ok: true,
      });
    }
    await policies.setLeaveYear(policy.id, null);
    await policies.setHolidays(policy.id, null, today);
    expect(await policies.removePolicy(policy.id)).toMatchObject({ ok: true });

    await policies.addPolicy({ country: "NZ", region: null, accountId: null });

    expect(
      await policies.policyAt({ country: "NZ", region: null, accountId: null }),
    ).toMatchObject({
      id: policy.id,
      template: null,
    });
  });
});

describe("the law, as a Worker has it", () => {
  let ids = 0;
  const idOf = (tag: string) =>
    `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

  /** Receives a Worker in `country`, on its template, employed from `startDate`. */
  async function received(
    country: Country,
    startDate: string,
    serviceDate: string | null = null,
    leavingDate: string | null = null,
  ) {
    if (!(await policies.policyAt({ country, region: null, accountId: null })))
      await adopted(country);
    const worker = {
      id: idOf("W"),
      name: "Ada Lovelace",
      role: "Engineer",
      location: "Somewhere",
      status: "Active",
      email: `ada${ids}@example.com`,
      country,
      region: null,
      startDate,
      serviceDate,
      ...(leavingDate && { leavingDate }),
      accountId: null,
      payGroupId: null,
      archived: false,
      version: 1,
      updatedAt: "2027-01-01T10:00:00.000Z",
      updatedBy: alice,
    } as WorkerRecord;
    await receive(
      db,
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: { id: idOf("E"), by: alice, worker },
      } as Parameters<typeof receive>[1],
      startDate,
    );
    return worker.id;
  }

  const entitlements = createEntitlementsData(db, alice, publisher);

  /** What the Worker has of the Type `name` on `on`, taking nothing, carried days too. */
  const theirs = async (workerId: string, name: string, on: string) =>
    earnedBy(await balanceOf(workerId, name, on), on);

  async function balanceOf(workerId: string, name: string, on: string) {
    await makeCarryOvers(db, on);
    const figures = await entitlements.leaveYearFigures([workerId], {
      today: on,
    });
    return figures
      .get(workerId)!
      .years[0]!.balances.find(({ type }) => type.name === name)!;
  }

  it("Chile: nothing in the first year, 15 days on the anniversary, 16 after 13 years with earlier employers", async () => {
    const joiner = await received("CL", "2027-01-04");
    const experienced = await received("CL", "2027-01-04", "2017-01-04");

    expect(await theirs(joiner, "Annual leave", "2027-12-31")).toBe(0);
    expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(15);
    expect(await theirs(experienced, "Annual leave", "2028-01-04")).toBe(15);
    // Two years' leave at most, the second with its extra day.
    expect(await theirs(experienced, "Annual leave", "2030-01-04")).toBe(31);
  });

  it("Argentina: 14 days whenever somebody joins, 21 once they pass five years in the year", async () => {
    const joiner = await received("AR", "2027-03-01");
    const experienced = await received("AR", "2027-03-01", "2022-06-01");

    expect(await theirs(joiner, "Annual leave", "2027-03-01")).toBe(14);
    expect(await theirs(experienced, "Annual leave", "2027-12-31")).toBe(21);
  });

  it("Australia: 4 weeks and 10 days of personal leave a year, building up for good", async () => {
    const worker = await received("AU", "2027-07-01");

    expect(await theirs(worker, "Annual leave", "2029-06-30")).toBe(40);
    expect(await theirs(worker, "Sickness", "2029-06-30")).toBe(20);
  });

  it("Bolivia: 15 days on each anniversary, never two years' at once", async () => {
    const worker = await received("BO", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2028-01-03")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2028-01-04")).toBe(15);
    expect(await theirs(worker, "Annual leave", "2029-01-04")).toBe(15);
  });

  it("Ecuador: 15 days after a year, one more for each year past five", async () => {
    const joiner = await received("EC", "2027-01-04");
    const experienced = await received("EC", "2027-01-04", "2021-01-04");

    expect(await theirs(joiner, "Annual leave", "2028-01-03")).toBe(0);
    expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(15);
    expect(await theirs(experienced, "Annual leave", "2028-01-04")).toBe(17);
  });

  it("South Africa: 3 days' family responsibility leave after 4 months, new each year", async () => {
    const worker = await received("ZA", "2027-01-04");

    expect(await theirs(worker, "Bereavement leave", "2027-05-03")).toBe(0);
    expect(await theirs(worker, "Bereavement leave", "2027-05-04")).toBe(3);
    expect(await theirs(worker, "Bereavement leave", "2028-01-04")).toBe(3);
    expect(await theirs(worker, "Sickness", "2027-01-04")).toBe(30);
  });

  it("Venezuela: 15 days after a year and 16 after the next", async () => {
    const worker = await received("VE", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2028-01-04")).toBe(15);
    expect(await theirs(worker, "Annual leave", "2029-01-04")).toBe(31);
  });

  it("New Zealand: 4 weeks after each 12 months, never behind", async () => {
    const early = await received("NZ", "2027-01-04");
    const late = await received("NZ", "2027-01-31");

    expect(await theirs(early, "Annual leave", "2028-01-03")).toBe(0);
    for (const [worker, day] of [
      [early, "01-04"],
      [late, "01-31"],
    ] as const) {
      for (const [year, weeks] of [
        ["2028", 4],
        ["2029", 8],
        ["2030", 12],
      ] as const) {
        expect(
          await theirs(worker, "Annual leave", `${year}-${day}`),
        ).toBeGreaterThanOrEqual(weeks * 5);
      }
    }
  });

  it("New Zealand: 10 days' sick leave after 6 months, 20 at most", async () => {
    const worker = await received("NZ", "2027-01-04");

    expect(await theirs(worker, "Sickness", "2027-07-03")).toBe(0);
    expect(await theirs(worker, "Sickness", "2027-07-04")).toBe(10);
    expect(await theirs(worker, "Sickness", "2028-07-04")).toBe(20);
    expect(await theirs(worker, "Sickness", "2029-07-04")).toBe(20);
  });

  it("Hong Kong: annual leave a year after it's earned, and sick days to 120", async () => {
    const joiner = await received("HK", "2027-01-04");
    const settled = await received("HK", "2017-01-04");

    expect(await theirs(joiner, "Annual leave", "2028-01-03")).toBe(0);
    expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(7);
    expect(await theirs(joiner, "Sickness", "2028-01-04")).toBe(24);
    // 8 days for the third year, taken in the fourth.
    expect(await theirs(joiner, "Annual leave", "2030-01-04")).toBe(8);
    expect(await theirs(settled, "Annual leave", "2027-01-04")).toBe(14);
    expect(await theirs(joiner, "Sickness", "2032-01-04")).toBe(120);
  });

  it("Japan: 10 days at 6 months, then each year's beside the last one's", async () => {
    const worker = await received("JP", "2027-04-01");

    expect(await theirs(worker, "Annual leave", "2027-09-30")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2027-10-01")).toBe(10);
    expect(await theirs(worker, "Annual leave", "2028-10-01")).toBe(21);
    expect(await theirs(worker, "Annual leave", "2029-10-01")).toBe(23);
  });

  it("Cambodia: a day and a half a month, to take after a year, and a day more after three", async () => {
    const worker = await received("KH", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2028-01-03")).toBe(0);
    expect(
      await theirs(worker, "Annual leave", "2028-01-04"),
    ).toBeGreaterThanOrEqual(18);
    // Three years of 18, and the fourth's 19.
    expect(
      await theirs(worker, "Annual leave", "2031-01-03"),
    ).toBeGreaterThanOrEqual(54 + 17);
  });

  it("South Korea: 11 days, 15 after a year, 16 after three and 25 at most", async () => {
    const joiner = await received("KR", "2027-01-04");
    const veteran = await received("KR", "2000-01-04");

    expect(await theirs(joiner, "Annual leave", "2027-01-04")).toBe(11);
    expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(15);
    expect(await theirs(joiner, "Annual leave", "2030-01-04")).toBe(16);
    expect(await theirs(veteran, "Annual leave", "2027-01-04")).toBe(25);
  });

  it("Denmark: 2.08 days a month from 1 September, each year's to take by 31 December of the next", async () => {
    const worker = await received("DK", "2027-09-01");

    expect(await theirs(worker, "Annual leave", "2027-10-31")).toBeCloseTo(
      4.17,
      2,
    );
    expect(await theirs(worker, "Annual leave", "2028-09-01")).toBe(25);
  });

  it("France and Finland: 30 weekdays from a whole year, still there in the next", async () => {
    const paris = await received("FR", "2027-06-01");
    const helsinki = await received("FI", "2027-04-01");

    expect(await theirs(paris, "Annual leave", "2027-11-30")).toBe(15);
    expect(await theirs(paris, "Annual leave", "2028-06-01")).toBe(30);
    expect(await theirs(helsinki, "Annual leave", "2028-04-01")).toBe(30);
  });

  it("Norway and Sweden: the whole year's leave for somebody who starts in August", async () => {
    const oslo = await received("NO", "2027-08-16");
    const stockholm = await received("SE", "2027-08-16");

    expect(await theirs(oslo, "Annual leave", "2027-08-16")).toBe(25);
    expect(await theirs(stockholm, "Annual leave", "2027-08-16")).toBe(25);
  });

  it("Germany: the whole 20 days after 6 months, and none before", async () => {
    const worker = await received("DE", "2027-02-01");

    expect(await theirs(worker, "Annual leave", "2027-07-31")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2027-08-01")).toBe(20);
  });

  it("Austria: a sixth week after 25 years", async () => {
    const newcomer = await received("AT", "2027-02-01");
    const veteran = await received("AT", "2027-02-01", "2001-02-01");

    expect(await theirs(newcomer, "Annual leave", "2027-02-01")).toBe(25);
    expect(await theirs(veteran, "Annual leave", "2027-02-01")).toBe(30);
  });

  it("Monaco: 2, 4 and 6 days more after 20, 25 and 30 years", async () => {
    for (const [since, days] of [
      ["2008-05-01", 30],
      ["2007-05-01", 32],
      ["2002-05-01", 34],
      ["1997-05-01", 36],
    ] as const) {
      const worker = await received("MC", "2027-05-01", since);
      expect(await theirs(worker, "Annual leave", "2028-05-01")).toBe(days);
    }
  });

  it("Ireland: 5 days' sick leave in the year they start, after 13 weeks", async () => {
    const worker = await received("IE", "2027-03-01");

    expect(await theirs(worker, "Sickness", "2027-05-30")).toBe(0);
    expect(await theirs(worker, "Sickness", "2027-05-31")).toBe(5);
    expect(await theirs(worker, "Sickness", "2028-01-01")).toBe(5);
  });

  it("Malta: 216 hours in 2027, with its 3 weekend public holidays, and 80 of sick leave", async () => {
    const worker = await received("MT", "2027-01-01");

    expect(await theirs(worker, "Annual leave", "2027-12-31")).toBe(216 * 60);
    expect(await theirs(worker, "Sickness", "2027-01-01")).toBe(80 * 60);
  });

  it.each([
    ["2027-01-01", 20, "2027-07-01"],
    ["2027-03-01", 20, "2027-09-01"],
    ["2027-04-01", 18, "2027-10-01"],
    ["2027-07-01", 12, "2028-01-01"],
    ["2027-07-15", 10, "2028-01-15"],
    ["2027-12-01", 2, "2028-06-01"],
  ])(
    "Portugal: someone who starts on %s has %d days for that year, from %s to 30 June, and 22 for the next",
    async (startDate, days, from) => {
      const worker = await received("PT", startDate);
      const on = (day: string) => theirs(worker, "Annual leave", day);

      const { entitlement } = await balanceOf(
        worker,
        "Annual leave",
        "2027-12-31",
      );
      expect(entitlement.proRated?.byMonth).toMatchObject({
        amount: 2,
        most: 20,
      });
      expect(await on(addDays(from, -1))).toBe(0);
      expect(await on(from)).toBe(from < "2028-01-01" ? days : days + 22);
      expect(await on("2028-06-30")).toBe(days + 22);
      expect(await on("2028-07-01")).toBe(22);
      expect(await on("2029-07-01")).toBe(22);
    },
  );

  it.each([
    // 8 full months of 2 days.
    ["2027-02-01", "2027-10-15", 16],
    // Before the 6 months are over: the note has these added.
    ["2027-02-01", "2027-06-30", 0],
    // A share of the second year's 22, 91 of 366 days, beside the first's 12.
    ["2027-07-01", "2028-03-31", 12 + 5.5],
    // And all of the third's, beside the second's, carried to 30 June.
    ["2027-07-01", "2029-03-31", 22 + 22],
  ])(
    "Portugal: someone who starts on %s and leaves on %s has %d days",
    async (startDate, leavingDate, days) => {
      const worker = await received("PT", startDate, null, leavingDate);

      expect(await theirs(worker, "Annual leave", leavingDate)).toBe(days);
    },
  );

  it("Belarus: nothing for 6 months, then the whole year's 24 calendar days, kept for good", async () => {
    const worker = await received("BY", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2027-07-03")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2027-07-04")).toBe(24);
    for (const [year, days] of [
      ["2028", 48],
      ["2029", 72],
      ["2030", 96],
    ] as const) {
      expect(await theirs(worker, "Annual leave", `${year}-01-04`)).toBe(days);
    }
  });

  it("Estonia: a joiner's share of the calendar year, after 6 months, and the next in full", async () => {
    const worker = await received("EE", "2027-04-01");

    expect(await theirs(worker, "Annual leave", "2027-09-30")).toBe(0);
    // 275 of 365 days of 28, rounded up.
    expect(await theirs(worker, "Annual leave", "2027-10-01")).toBe(22);
  });

  it("Greece: 20, 21 and 22 days by calendar year, and 25 at once after 12 years with earlier employers", async () => {
    const worker = await received("GR", "2027-01-01");
    const experienced = await received("GR", "2027-01-01", "2017-01-01");

    expect(await theirs(worker, "Annual leave", "2027-04-01")).toBe(20);
    // After 31 March nothing of the year before is left.
    expect(await theirs(worker, "Annual leave", "2028-04-01")).toBe(21);
    expect(await theirs(worker, "Annual leave", "2029-04-01")).toBe(22);
    expect(await theirs(experienced, "Annual leave", "2027-04-01")).toBe(25);
  });

  it("Hungary: a joiner's share of 15 days' sick leave, and none carried over", async () => {
    const worker = await received("HU", "2027-07-01");

    expect(await theirs(worker, "Sickness", "2027-07-01")).toBe(8);
    expect(await theirs(worker, "Sickness", "2028-01-01")).toBe(15);
  });

  it("Turkey: 14 days a year to the fifth anniversary, 20 from the sixth and 26 from the fifteenth", async () => {
    const worker = await received("TR", "2027-01-04");
    const earned = [];
    for (const year of [2028, 2032, 2033, 2041, 2042]) {
      const [before, on] = [
        await theirs(worker, "Annual leave", `${year}-01-03`),
        await theirs(worker, "Annual leave", `${year}-01-04`),
      ];
      earned.push(on - before);
    }

    expect(earned).toEqual([14, 14, 20, 20, 26]);
  });

  it("Kuwait: all 30 days after 6 months, and two years' at most", async () => {
    const worker = await received("KW", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2027-07-03")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2027-07-04")).toBe(30);
    expect(await theirs(worker, "Annual leave", "2028-01-04")).toBe(60);
  });

  it("Iraq: 21 calendar days after a year, 2 more after 5 years' service", async () => {
    const joiner = await received("IQ", "2027-01-04");
    const experienced = await received("IQ", "2027-01-04", "2022-01-04");

    expect(await theirs(joiner, "Annual leave", "2028-01-03")).toBe(0);
    expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(21);
    expect(await theirs(experienced, "Annual leave", "2028-01-04")).toBe(23);
  });

  it("Lebanon: a month's sick leave after 3 months, two after 2 years", async () => {
    const worker = await received("LB", "2027-01-04");

    expect(await theirs(worker, "Sickness", "2027-04-03")).toBe(0);
    expect(await theirs(worker, "Sickness", "2027-04-04")).toBe(31);
    expect(await theirs(worker, "Sickness", "2029-01-04")).toBe(62);
  });

  it("Iran: 26 days over the Iranian year, at most 9 kept", async () => {
    const worker = await received("IR", "2027-03-21");

    expect(await theirs(worker, "Annual leave", "2028-03-20")).toBe(26);
    expect(await theirs(worker, "Annual leave", "2028-03-21")).toBe(9);
  });

  it("Kenya: 21 days over the year, and 45 days' sick leave after 2 months", async () => {
    const worker = await received("KE", "2027-01-04");

    expect(await theirs(worker, "Sickness", "2027-03-03")).toBe(0);
    expect(await theirs(worker, "Sickness", "2027-03-04")).toBe(45);
    expect(await theirs(worker, "Annual leave", "2028-01-03")).toBe(21);
  });

  it("Egypt: 15 days after 6 months, 21 the next year, and 30 at once after 10 years with earlier employers", async () => {
    const joiner = await received("EG", "2027-01-04");
    const experienced = await received("EG", "2027-01-04", "2017-01-04");

    expect(await theirs(joiner, "Annual leave", "2027-07-03")).toBe(0);
    expect(await theirs(joiner, "Annual leave", "2027-07-04")).toBe(15);
    expect(await theirs(joiner, "Annual leave", "2028-01-04")).toBe(15 + 21);
    expect(await theirs(experienced, "Annual leave", "2027-07-04")).toBe(30);
  });

  it("Rwanda: nothing for a year, then its 18 days, and 19 a year after three", async () => {
    const worker = await received("RW", "2027-01-04");
    const experienced = await received("RW", "2027-01-04", "2024-01-04");

    expect(await theirs(worker, "Annual leave", "2027-12-31")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2028-01-04")).toBe(18);
    expect(await theirs(experienced, "Annual leave", "2028-01-04")).toBe(19);
  });

  it("Ghana: a joiner's whole 15 days in their first calendar year, kept for good", async () => {
    const worker = await received("GH", "2027-07-01");

    expect(await theirs(worker, "Annual leave", "2027-07-01")).toBe(15);
    expect(await theirs(worker, "Annual leave", "2028-01-01")).toBe(15 + 15);
  });

  it.each([
    ["Nigeria", "NG", 6, 12],
    ["Guatemala", "GT", 15, 30],
    // 6 days in the first year and 9 in the second.
    ["Puerto Rico", "PR", 6, 15],
    ["Haiti", "HT", 15, 30],
  ] as const)(
    "%s: each year's leave from the next, never lost",
    async (_, country, first, second) => {
      const worker = await received(country, "2027-01-04");

      expect(await theirs(worker, "Annual leave", "2028-01-04")).toBe(first);
      expect(await theirs(worker, "Annual leave", "2029-01-04")).toBe(second);
    },
  );

  it.each([
    ["Côte d’Ivoire", "CI", 27, 28],
    ["Barbados", "BB", 15, 20],
    ["Cameroon", "CM", 18, 20],
  ] as const)(
    "%s: more leave as soon as five years are done",
    async (_, country, before, after) => {
      const fourYears = await received(country, "2027-01-04", "2024-01-04");
      const fiveYears = await received(country, "2027-01-04", "2023-01-04");

      expect(await theirs(fourYears, "Annual leave", "2028-01-04")).toBe(
        before,
      );
      expect(await theirs(fiveYears, "Annual leave", "2028-01-04")).toBe(after);
    },
  );

  it("Gabon: two more days once four years are done, for the fifth", async () => {
    const threeYears = await received("GA", "2027-01-04", "2025-01-04");
    const fourYears = await received("GA", "2027-01-04", "2024-01-04");

    expect(await theirs(threeYears, "Annual leave", "2028-01-04")).toBe(24);
    expect(await theirs(fourYears, "Annual leave", "2028-01-04")).toBe(26);
  });

  it("Panama: 30 days after 11 months, one for every 11 of service", async () => {
    const worker = await received("PA", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2027-12-03")).toBe(0);
    expect(
      await theirs(worker, "Annual leave", "2027-12-04"),
    ).toBeGreaterThanOrEqual(30);
  });

  it("Zimbabwe: no vacation leave earned in the first year, and a month's in the second", async () => {
    const worker = await received("ZW", "2027-01-04");

    expect(await theirs(worker, "Annual leave", "2028-01-03")).toBe(0);
    expect(await theirs(worker, "Annual leave", "2029-01-03")).toBe(31);
  });
});
