// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { casesText } from "../app/lib/cases.ts";
import { occasionLineText } from "../app/lib/occasion-figures.ts";
import { whatForText } from "../app/lib/occasions.ts";
import type { PolicyEntry } from "../app/lib/policies.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";

// Leave for an Occasion (ADR 0103), seeded on an empty database after every
// other part, as the migrator and the e2e run seed it, on the e2e run's
// fixed today: each state the README lists, as My time off shows it.

const today = "2026-06-15";
const granite = seededAccount("Granite & Co");
const { owner, warned } = await seededOn(today, (db) =>
  Promise.resolve(localSeedOn(today)(db)),
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());

const idOf = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

/** The Worker named `name`'s Leave year `year`, as My time off shows it. */
async function yearOf(name: string, year = 2026) {
  const workerId = idOf(name);
  const { view } = await workerYearOf(
    contextOf(createTimeData(owner), { policies, timeOff, today }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId, year: String(year), path: "/my-time-off" },
  );
  return view;
}

const typeNames = async () =>
  Object.fromEntries(
    (await policies.listTypes()).map(({ id, name }) => [id, name]),
  );

/** The rows of the Worker's cards for an Occasion, in words, by Type. */
async function rowsOf(name: string, year?: number) {
  const names = await typeNames();
  return Object.fromEntries(
    (await yearOf(name, year)).occasionCards.map(({ typeId, rows }) => [
      names[typeId],
      rows.map((row) => [
        whatForText(row),
        occasionLineText(row),
        ...row.warnings,
        ...row.adjusted,
      ]),
    ]),
  );
}

/** What the Policy at `country` (and `accountId`) sets, by Type's name. */
async function entriesAt(country: "GB" | "FR" | "ES", accountId?: string) {
  const names = await typeNames();
  const policy = await policies.policyAt({
    country,
    region: null,
    accountId: accountId ?? null,
  });
  return Object.fromEntries(
    Object.entries(policy?.entries ?? {}).map(([id, entry]) => [
      names[id],
      entry,
    ]),
  ) as Record<string, PolicyEntry | undefined>;
}

/** What a Type counted per Occasion gives by Case, in words. */
function casesIn(entry: PolicyEntry | undefined) {
  if (!entry || entry === "withdrawn") return undefined;
  const { counting } = entry;
  return counting.per === "occasion" && "cases" in counting.gives
    ? casesText(counting.gives.cases, counting.unit).split("; ")
    : undefined;
}

describe("Time's seeded leave for an Occasion", () => {
  it("adds the United Kingdom's to the Policy parental leave's seed made, beside what it set", async () => {
    const entries = await entriesAt("GB");

    expect(entries).toHaveProperty("Annual leave");
    expect(entries).toHaveProperty("Maternity leave");
    expect(entries["Parental bereavement leave"]).toEqual({
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "occasion",
        unit: "weeks",
        proRate: false,
        gives: {
          allowance: 2,
          deadline: { by: "finish", count: 56, unit: "weeks" },
          mostBlocks: 2,
        },
      },
    });
    expect(entries["Time off for dependants"]).toEqual({
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: { allowance: null, deadline: null, mostBlocks: null },
      },
    });
  });

  it("adds Spain's to the Policy the Timesheets' seed made: permisos by Case, and marriage leave in calendar days", async () => {
    const entries = await entriesAt("ES");

    expect(casesIn(entries["Permisos"])).toEqual([
      "Death of a spouse, partner, parent or child, 10 days, start within 4 weeks",
      "Death of another close relative, 3 days, start within 4 weeks",
      "A relative’s serious illness or hospital stay, 5 days",
      "Moving home, 1 day",
      "A public duty, voting included, No fixed amount",
    ]);
    expect(entries["Marriage leave"]).toMatchObject({
      counting: {
        per: "occasion",
        unit: "calendarDays",
        gives: { allowance: 15 },
      },
    });
    expect(
      (await policies.policyAt({
        country: "ES",
        region: null,
        accountId: null,
      }))!.timesheet,
    ).toMatchObject({
      state: "required",
    });
  });

  it("adds France's family-event leave by Case, and Granite & Co's there, which differs from it", async () => {
    expect(casesIn((await entriesAt("FR"))["Family-event leave"])).toEqual([
      "Own marriage or PACS, 4 days",
      "A child’s marriage, 1 day",
      "Birth or adoption of a child, 3 days",
      "Death of a child, 12 days",
      "Mourning a child under 25, 8 days, finish within 1 year, up to 2 Blocks",
      "Death of a spouse, partner, parent or sibling, 3 days",
      "Learning of a child’s disability or serious illness, 10 days",
    ]);
    // More for a marriage, one Case renamed so that it covers more people,
    // and one of its own.
    expect(
      casesIn((await entriesAt("FR", granite))["Family-event leave"]),
    ).toEqual([
      "Own marriage or PACS, 5 days",
      "A child’s marriage, 1 day",
      "Birth or adoption of a child, 3 days",
      "Death of a child, 12 days",
      "Mourning a child under 25, 8 days, finish within 1 year, up to 2 Blocks",
      "Death of any close relative, 5 days",
      "Learning of a child’s disability or serious illness, 10 days",
      "Moving home, 1 day",
    ]);
  });

  describe("each state, on 15 June 2026", () => {
    it("some left, over, two for the same Case, and a request to decide: Camille Lefèvre", async () => {
      expect(await rowsOf("Camille Lefèvre")).toEqual({
        "Family-event leave": [
          [
            "Death of any close relative, 1 Apr 2026",
            "5 days taken · All used",
          ],
          ["Own marriage or PACS, 18 Apr 2026", "3 days taken · 2 days left"],
          ["Moving home, 6 May 2026", "2 days taken · 1 day over"],
          [
            "Death of any close relative, 11 Jun 2026",
            "3 days awaiting a decision · 2 days left",
          ],
        ],
      });
      expect((await yearOf("Camille Lefèvre")).timeOff).toContainEqual(
        expect.objectContaining({
          firstDay: "2026-06-18",
          lastDay: "2026-06-22",
          state: "requested",
        }),
      );
    });

    it("late, an Adjustment, and calendar days to decide: Íñigo Fernández", async () => {
      expect(await rowsOf("Íñigo Fernández")).toEqual({
        Permisos: [
          [
            "Death of a spouse, partner, parent or child, 12 Mar 2026",
            "10 days taken · All used",
            "Starts after 8 Apr 2026, the last day to start it.",
          ],
          [
            "Death of another close relative, 8 May 2026",
            "4 days taken · 1 day lapsed",
            "Added 2 days: “The funeral was in Tenerife, so the 2 days for travel”.",
          ],
        ],
        "Marriage leave": [
          ["25 Jul 2026", "15 calendar days awaiting a decision · All used"],
        ],
      });
    });

    it("lapsed, in the Leave year that holds its date: Callum Reid", async () => {
      expect(await rowsOf("Callum Reid", 2025)).toEqual({
        "Parental bereavement leave": [
          ["21 Apr 2025", "1 week taken · 1 week lapsed"],
        ],
      });
      expect(await rowsOf("Callum Reid")).toEqual({});
    });

    it("no fixed amount, needing no approval: Priyanka Nair", async () => {
      expect(await rowsOf("Priyanka Nair")).toEqual({
        "Time off for dependants": [
          ["3 Jun 2026", "1 day taken · No fixed amount"],
        ],
      });
    });

    it("one that takes no more, its Type since made not to count: Daniel Okafor", async () => {
      expect(await rowsOf("Daniel Okafor")).toEqual({
        "Compassionate leave": [
          ["1 May 2026", "2 days taken · No more can be taken"],
        ],
      });
      expect((await entriesAt("GB"))["Compassionate leave"]).toMatchObject({
        counting: { per: "none" },
      });
    });
  });

  it("leaves nothing out, and nothing to send", async () => {
    expect(warned()).toEqual([]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("gives each Occasion a History of its own, by who would have acted", async () => {
    const authors = await owner
      .selectFrom("history")
      .select("author")
      .where("recordKind", "=", "occasion")
      .execute();
    expect(
      new Set(authors.map(({ author }) => (author as { name: string }).name)),
    ).toEqual(
      new Set([
        "Camille Lefèvre",
        "Íñigo Fernández",
        "Callum Reid",
        "Priyanka Nair",
        "Daniel Okafor",
      ]),
    );
  });
});
