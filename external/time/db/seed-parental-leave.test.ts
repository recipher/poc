// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { doesNotCount } from "../app/lib/policies.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { seededAccount } from "./seeded-accounts.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

// eslint-disable-next-line poc/cite-the-adr -- #812 holds the parental leave seed's design, recorded nowhere else.
// Parental leave and Protected days, seeded on an empty database as the
// migrator seeds it, on the e2e run's fixed today, so each row of #812's
// Workers table holds.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";
const cobalt = seededAccount("Cobalt Facilities");
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());

/** The Worker named `name`'s Leave year `year`, as My time off shows it. */
async function yearOf(name: string, year = 2026) {
  const workerId = seededWorkers.find((worker) => worker.name === name)!.id;
  const { view } = await workerYearOf(
    contextOf(createTimeData(owner), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId, year: String(year), path: "/my-time-off" },
  );
  return view;
}

/** The Worker's Arrival cards in Leave year `year`, in words. */
async function cardsOf(name: string, year = 2026) {
  return (await yearOf(name, year)).arrivalCards.map(
    ({ typeName, figure, of, when, split, warning, adjusted }) => ({
      typeName,
      figure,
      of,
      when,
      split,
      warning,
      adjusted,
    }),
  );
}

/** A card as `cardsOf` gives it, with no warning or Adjustment. */
const card = (
  typeName: string,
  figure: string,
  of: string | undefined,
  when: string,
  split: string,
  { warning, adjusted = [] }: { warning?: string; adjusted?: string[] } = {},
) => ({ typeName, figure, of, when, split, warning, adjusted });

/**
 * The Worker's Annual leave Carry-over into 2026: its ordinary days and
 * each Protected part that kept any, as `[protecting Type, days, use by]`.
 */
async function carriedInto2026(name: string) {
  const balance = (await yearOf(name)).balances.find(
    ({ year, type }) => year === 2026 && type.name === "Annual leave",
  )!;
  const [carryOver] = balance.entitlement!.carryOvers!;
  return {
    leftOver: carryOver!.leftOver,
    days: carryOver!.days,
    protectedDays: (carryOver!.protectedDays ?? [])
      .filter(({ days }) => days > 0)
      .map(({ protectorName, days, useBy }) => [protectorName, days, useBy]),
  };
}

beforeAll(async () => {
  await seedRecords(owner, today);
  await seedParentalLeave(owner, today);
});

/** Per Arrival, as a Policy sets it, the server fixing approval and backdating. */
const perArrival = (
  unit: "weeks" | "days",
  allowance: number | null,
  opensWeeksBefore: number,
  closes: [number, "weeks" | "months" | "years"],
  mostBlocks: number | null = null,
  allowanceForSeveral: number | null = null,
) => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit,
    allowance,
    allowanceForSeveral,
    window: {
      opensWeeksBefore,
      closes: { count: closes[0], unit: closes[1] },
    },
    mostBlocks,
  },
});

/** Annual leave per Leave year, with its ordinary rule and Protected days. */
const annual = (
  allowance: number,
  expiryMonths: number | null,
  protectedBy: Record<string, number | null>,
) => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance,
    carryOver: {
      tiers: [{ cap: 5, expiryMonths }],
      deficitCarries: false,
      protectedBy: Object.entries(protectedBy).map(([name, months]) => ({
        name,
        expiryMonths: months,
      })),
    },
  },
});

/** The Policy at `country` (and `accountId`), its entries named by Type. */
async function policyAt(country: string | null, accountId: string | null) {
  const types = Object.fromEntries(
    (await policies.listTypes()).map(({ id, name }) => [id, name]),
  );
  const policy = (await policies.policiesInUse()).find(
    (policy) => policy.country === country && policy.accountId === accountId,
  );
  if (!policy) return undefined;
  return Object.fromEntries(
    Object.entries(policy.entries).map(([id, entry]) => [
      types[id],
      typeof entry === "object" && entry.counting.per === "leaveYear"
        ? {
            ...entry,
            counting: {
              ...entry.counting,
              carryOver: {
                ...entry.counting.carryOver,
                protectedBy: entry.counting.carryOver.protectedBy
                  .map(({ typeId, expiryMonths }) => ({
                    name: types[typeId],
                    expiryMonths,
                  }))
                  .sort((a, b) => a.name!.localeCompare(b.name!)),
              },
            },
          }
        : entry,
    ]),
  );
}

describe("Time's seeded parental leave", () => {
  it("adds the four Types, as Leave", async () => {
    const types = await policies.listTypes();
    for (const name of [
      "Maternity leave",
      "Paternity leave",
      "Adoption leave",
      "Shared parental leave",
    ]) {
      expect(types).toContainEqual(
        expect.objectContaining({ name, family: "leave", archived: false }),
      );
    }
    expect(types).toHaveLength(9);
  });

  it("holds the Policies' agreed figures, Parental leave still not counting on the Default", async () => {
    expect((await policyAt(null, null))!["Parental leave"]).toEqual({
      approval: true,
      backdating: "none",
      counting: doesNotCount,
    });
    expect(await policyAt("GB", null)).toEqual({
      "Annual leave": annual(28, 3, {
        "Adoption leave": 12,
        "Maternity leave": 12,
        "Parental leave": 12,
        "Paternity leave": 12,
        "Shared parental leave": 12,
        Sickness: 18,
      }),
      "Maternity leave": perArrival("weeks", 52, 11, [1, "years"], 1),
      "Paternity leave": perArrival("weeks", 2, 0, [52, "weeks"], 2),
      "Adoption leave": perArrival("weeks", 52, 2, [1, "years"], 1),
      "Shared parental leave": perArrival("weeks", 50, 0, [1, "years"], 3),
      "Parental leave": perArrival("weeks", 18, 0, [18, "years"]),
    });
    expect(await policyAt("GB", cobalt)).toEqual({
      "Paternity leave": perArrival("weeks", 2, 0, [52, "weeks"], 1),
    });
    expect(await policyAt("DE", null)).toEqual({
      "Annual leave": annual(30, 3, {
        "Maternity leave": 12,
        "Parental leave": 12,
        Sickness: 15,
      }),
      "Maternity leave": perArrival("weeks", 14, 6, [12, "weeks"], null, 18),
      "Parental leave": perArrival("weeks", 156, 0, [8, "years"], 3),
    });
    expect(await policyAt("SE", null)).toEqual({
      "Annual leave": annual(25, null, {}),
      "Maternity leave": perArrival("weeks", 14, 7, [7, "weeks"]),
      "Paternity leave": perArrival("days", 10, 0, [2, "months"], null, 20),
      "Parental leave": perArrival("weeks", null, 8, [18, "months"]),
    });
    expect(await policyAt("US", null)).toEqual({
      "Annual leave": annual(15, 3, {}),
      "Parental leave": perArrival("days", 60, 0, [1, "years"]),
    });
  });

  describe("the Workers on Cobalt Facilities, on 15 June 2026", () => {
    it("Emily Carter: 52 weeks of Maternity leave across two Leave years, and 18 Protected days to use by 31 Dec 2026", async () => {
      const maternity = card(
        "Maternity leave",
        "0 weeks left",
        "of 52 weeks",
        "Birth, 5 Nov 2025 · take it by 4 Nov 2026",
        "35 weeks taken · 17 weeks booked · 0 weeks awaiting a decision",
      );
      expect(await cardsOf("Emily Carter", 2025)).toEqual([maternity]);
      expect(await cardsOf("Emily Carter")).toEqual([maternity]);
      expect((await yearOf("Emily Carter")).timeOff).toContainEqual(
        expect.objectContaining({
          firstDay: "2025-10-13",
          lastDay: "2026-10-11",
          state: "approved",
        }),
      );
      expect(
        (await yearOf("Emily Carter")).arrivals.map(
          ({ expectedDate, actualDate }) => ({ expectedDate, actualDate }),
        ),
      ).toEqual([{ expectedDate: "2025-11-10", actualDate: "2025-11-05" }]);
      expect(await carriedInto2026("Emily Carter")).toEqual({
        leftOver: 18,
        days: 0,
        protectedDays: [["Maternity leave", 18, "2026-12-31"]],
      });
    });

    it("Daniel Okafor: a week of Paternity leave taken, the second asked for to the Window's close on 28 June, a Block too many", async () => {
      expect(await cardsOf("Daniel Okafor")).toEqual([
        card(
          "Paternity leave",
          "0 weeks left",
          "of 2 weeks",
          "Birth, 30 Jun 2025 · take it by 28 Jun 2026",
          "1 week taken · 0 weeks booked · 1 week awaiting a decision",
          { warning: "In 2 Blocks: the Policy expects one." },
        ),
      ]);
      expect((await yearOf("Daniel Okafor")).timeOff).toContainEqual(
        expect.objectContaining({
          firstDay: "2026-06-22",
          lastDay: "2026-06-28",
          state: "requested",
        }),
      );
    });

    it("Priyanka Nair: 20 weeks of Adoption leave, then 8 of Shared parental leave, both asked for one placement", async () => {
      const view = await yearOf("Priyanka Nair");
      expect(await cardsOf("Priyanka Nair")).toEqual([
        card(
          "Adoption leave",
          "32 weeks left",
          "of 52 weeks",
          "Placement, expected 27 Jul 2026 · take it by 26 Jul 2027",
          "0 weeks taken · 0 weeks booked · 20 weeks awaiting a decision",
        ),
        card(
          "Shared parental leave",
          "42 weeks left",
          "of 50 weeks",
          "Placement, expected 27 Jul 2026 · take it by 26 Jul 2027",
          "0 weeks taken · 0 weeks booked · 8 weeks awaiting a decision",
        ),
      ]);
      // One Arrival, so one decision card in Team.
      expect(view.arrivals).toHaveLength(1);
      expect(
        (await yearOf("Priyanka Nair", 2027)).timeOff.map(
          ({ firstDay, lastDay, state }) => ({ firstDay, lastDay, state }),
        ),
      ).toEqual([
        { firstDay: "2026-12-14", lastDay: "2027-02-07", state: "requested" },
      ]);
    });

    it("Lena Hoffmann: Maternity leave of 15 weeks 3 days, its first 10 days outside the Window, then 52 weeks of Parental leave and 15 days less Annual leave", async () => {
      const view = await yearOf("Lena Hoffmann");
      expect(await cardsOf("Lena Hoffmann")).toEqual([
        card(
          "Maternity leave",
          "1 week 3 days over",
          undefined,
          "Birth, 30 Apr 2026 · take it by 22 Jul 2026",
          "14 weeks taken · 1 week 3 days booked · 0 weeks awaiting a decision",
        ),
        card(
          "Parental leave",
          "104 weeks left",
          "of 156 weeks",
          "Birth, 30 Apr 2026 · take it by 29 Apr 2034",
          "0 weeks taken · 52 weeks booked · 0 weeks awaiting a decision",
        ),
      ]);
      expect(view.arrivalOutside).toEqual([
        "Birth, 30 Apr 2026: 1 week 3 days of Maternity leave are before 19 Mar 2026, when it may start. They stay and keep counting unless someone changes their dates.",
      ]);
      expect(view.arrivals[0]).toMatchObject({
        expectedDate: "2026-04-20",
        actualDate: "2026-04-30",
      });
      expect(view.timeOff).toContainEqual(
        expect.objectContaining({
          firstDay: "2026-06-25",
          lastDay: "2027-06-23",
          state: "approved",
        }),
      );
      const annual = view.balances.find(
        ({ year, type }) => year === 2026 && type.name === "Annual leave",
      )!;
      expect(annual.entitlement!.adjustments).toEqual([
        expect.objectContaining({ days: -15, leaveYearStart: "2026-01-01" }),
      ]);
    });

    it("Jonas Weber: a long Sickness last year, 22 Protected days to use by 31 Mar 2027", async () => {
      expect(await cardsOf("Jonas Weber")).toEqual([]);
      expect(await carriedInto2026("Jonas Weber")).toEqual({
        leftOver: 22,
        days: 0,
        protectedDays: [["Sickness", 22, "2027-03-31"]],
      });
    });

    it("Erik Lindqvist: twins, 10 of 20 Working days of Paternity leave, 3 of them outside the Window", async () => {
      const view = await yearOf("Erik Lindqvist");
      expect(await cardsOf("Erik Lindqvist")).toEqual([
        card(
          "Paternity leave",
          "10 days left",
          "of 20 days",
          "Birth of twins, 4 Jun 2026 · take it by 3 Aug 2026",
          "10 days taken · 0 days booked · 0 days awaiting a decision",
        ),
      ]);
      expect(view.arrivals[0]).toMatchObject({
        children: 2,
        expectedDate: "2026-06-01",
        actualDate: "2026-06-04",
      });
      expect(view.arrivalOutside).toEqual([
        "Birth of twins, 4 Jun 2026: 3 days of Paternity leave are before 4 Jun 2026, when it may start. They stay and keep counting unless someone changes their dates.",
      ]);
    });

    it("Maja Nyström: due 29 June, Maternity leave from 11 May to 16 Aug, then 52 weeks of Parental leave with no limit but the Window", async () => {
      expect(await cardsOf("Maja Nyström")).toEqual([
        card(
          "Maternity leave",
          "0 weeks left",
          "of 14 weeks",
          "Birth, due 29 Jun 2026 · take it by 16 Aug 2026",
          "5 weeks taken · 9 weeks booked · 0 weeks awaiting a decision",
        ),
        card(
          "Parental leave",
          "No limit but the Window",
          undefined,
          "Birth, due 29 Jun 2026 · take it by 28 Dec 2027",
          "0 weeks taken · 52 weeks booked · 0 weeks awaiting a decision",
        ),
      ]);
      expect((await yearOf("Maja Nyström")).timeOff).toContainEqual(
        expect.objectContaining({
          firstDay: "2026-05-11",
          lastDay: "2026-08-16",
        }),
      );
    });

    it("Marcus Johnson: a first child's Window ended with 15 of 60 days lapsed, a second's only request Declined", async () => {
      expect(await cardsOf("Marcus Johnson", 2025)).toEqual([
        card(
          "Parental leave",
          "15 days lapsed",
          "of 60 days",
          "Birth, 12 May 2025 · ended 11 May 2026",
          "45 days taken · 0 days booked · 0 days awaiting a decision",
        ),
      ]);
      const view = await yearOf("Marcus Johnson");
      expect(view.arrivalCards).toEqual([]);
      // Shown only in "Which Arrival?".
      expect(
        view.arrivals.map(({ expectedDate, shown }) => ({
          expectedDate,
          shown,
        })),
      ).toEqual([
        { expectedDate: "2025-05-12", shown: true },
        { expectedDate: "2026-09-21", shown: false },
      ]);
    });

    it("Ashley Nguyen: the Window extended by 8 weeks to 20 July, with leave in several Blocks", async () => {
      expect(await cardsOf("Ashley Nguyen")).toEqual([
        card(
          "Parental leave",
          "20 days left",
          "of 60 days",
          "Birth, 26 May 2025 · take it by 20 Jul 2026",
          "30 days taken · 10 days booked · 0 days awaiting a decision",
          {
            adjusted: [
              "Extended by 8 weeks: “Back early for the Harbour contract, so the weeks given back”.",
            ],
          },
        ),
      ]);
      expect(
        (await yearOf("Ashley Nguyen")).timeOff.map(
          ({ firstDay, lastDay }) => ({ firstDay, lastDay }),
        ),
      ).toEqual([{ firstDay: "2026-07-06", lastDay: "2026-07-17" }]);
    });
  });

  it("sends nothing, leaving the outbox empty", async () => {
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });
});
