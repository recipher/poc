// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import {
  regularCycleOf,
  type SupplementaryCycleKey,
} from "../lib/schedules/schedule-keys.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import {
  addAccountPayGroup,
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules.ts";
import { entitiesToolsAs } from "../test/tools.ts";
import { acme, brightside, workerFixtures } from "../test/workers.ts";

// The cases add Legal Entities, generate their Schedules and approve them,
// each in a Country of its own, with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const { addWorker } = workerFixtures(db, owner);

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** Today: Friday 11 December 2026, so Dec 2026 is the first period. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * Generates the Pay group's Schedules for the periods starting `from` to
 * `to`, and approves those starting by `liveTo` (`to`, unless given).
 */
async function schedule(
  payGroupId: string,
  {
    from = "2026-12-01",
    to = "2027-02-01",
    liveTo = to,
  }: { from?: string; to?: string; liveTo?: string } = {},
) {
  const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
    from,
    to,
  });
  if (!generated.ok) throw new Error(generated.failure);
  const drafts = (await data.listSchedules(payGroupId)).flatMap(
    ({ first, draft }) => (draft && first <= liveTo ? [draft.id] : []),
  );
  const approved = await data.approveSchedules(payGroupId, drafts);
  if (!approved.ok) throw new Error(approved.failure);
}

/**
 * Generates the Supplementary cycle `cycle`'s Schedules for the periods
 * starting `from` to `to`, and approves them all.
 */
async function scheduleSupplementary(
  cycle: SupplementaryCycleKey,
  { from, to }: { from: string; to: string },
) {
  const generated = await data.generateSchedules(cycle, { from, to });
  if (!generated.ok) throw new Error(generated.failure);
  const drafts = (await data.listCycleSchedules(cycle)).flatMap(({ draft }) =>
    draft ? [draft.id] : [],
  );
  const approved = await data.approveSchedules(cycle.payGroupId, drafts);
  if (!approved.ok) throw new Error(approved.failure);
}

/**
 * Adds the Pay group `payGroupId` an Off-cycle `name` picked for
 * `payDate`, built against a new Off-cycle milestone set, and approves its
 * Draft. Its id.
 */
async function addLiveOffCycle(
  payGroupId: string,
  { name, payDate }: { name: string; payDate: string },
) {
  const milestoneSetId = await addMilestoneSet(owner, {
    name: `Off-cycle set ${newId()}`,
    frequency: null,
    milestones: [funding, payDateMilestone],
  });
  const added = await data.addOffCycle(payGroupId, {
    name,
    payDate,
    milestoneSetId,
  });
  if (!added.ok) throw new Error(added.failure);
  const offCycleId = added.value.offCycle.id;
  const { draft } = await data.listOffCycleSchedules({
    kind: "off-cycle",
    payGroupId,
    offCycleId,
  });
  const approved = await data.approveSchedules(payGroupId, [draft!.id]);
  if (!approved.ok) throw new Error(approved.failure);
  return offCycleId;
}

/** An Internal Legal Entity in `country`, no Holidays held, with one Monthly Pay group. */
async function addPayGroupIn(country: Country) {
  const added = await addSchedulablePayGroup(owner, data, country);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  return added;
}

/** A Payroll manager of Acme Construction, who may use Entities' Tools. */
const payrollManager: Grants = {
  "app:entities": ["can_view", "can_use_tools"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

interface Found {
  note: string;
  total: number;
  page: number;
  pages: number;
  payDates: {
    payDate: string;
    period?: string;
    cycle?: { kind: "supplementary" | "off-cycle"; name: string };
    moved?: string;
    payGroup: { id: string; name: string; link: string };
    legalEntity: { id: string; legalName: string; link: string };
  }[];
}

type As = Parameters<typeof entitiesToolsAs>[1];

const run = (input: Record<string, unknown>, as?: As) =>
  entitiesToolsAs(db, as).run("find_pay_dates", input);

/** `find_pay_dates`' result for `input`, as `as` (an Administrator, unless given). */
async function find(input: Record<string, unknown>, as?: As) {
  const ran = await run(input, as);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Found), bytes: ran.bytes };
}

const dates = (found: Found) =>
  found.payDates.map(({ payDate, payGroup }) => [payDate, payGroup.id]);

const noSuch = (what: string) => ({
  status: 200,
  refusal: {
    reason: "not_found",
    message: `No such ${what} among those the User can see.`,
  },
});

const live =
  "These are the Pay dates of Live Schedules only, from today on: a Pay period with no Live Schedule, such as one whose Schedule is still a Draft, has no Pay date here.";

describe("find_pay_dates", () => {
  it("returns a Pay group's coming Pay dates from its Live Schedules, soonest first, with an exact total, each with its Pay period, Pay group, Legal Entity and ready-made links", async () => {
    const { payGroupId, legalEntityId } = await addPayGroupIn("FR");
    await schedule(payGroupId, { liveTo: "2027-01-01" });
    const legalEntity = await data.findLegalEntity(legalEntityId);

    const ran = await run({ payGroup: payGroupId });

    expect(ran).toMatchObject({ status: 200 });
    const of = {
      payGroup: {
        id: payGroupId,
        name: "Monthly",
        link: `/entities/schedules/${payGroupId}`,
      },
      legalEntity: {
        id: legalEntityId,
        legalName: legalEntity!.legalName,
        link: `/entities/entities/${legalEntityId}`,
      },
    };
    expect("result" in ran && ran.result).toEqual({
      note: live,
      total: 2,
      page: 1,
      pages: 1,
      // February's is a Draft still.
      payDates: [
        { payDate: "2026-12-31", period: "Dec 2026", ...of },
        {
          payDate: "2027-01-29",
          period: "Jan 2027",
          moved: "Moved from Sun 31 Jan (Sunday: Legal entity, FR)",
          ...of,
        },
      ],
    });
  });

  it("returns a Supplementary cycle's Pay dates, labelled at its own Pay frequency, and an Off-cycle's, with no Pay period, beside the Regular cycle's, each named by its `cycle`, and leaves out an Archived one's", async () => {
    const added = await addPayGroupIn("NO");
    const { payGroupId, legalEntityId } = added;
    await schedule(payGroupId, { to: "2027-01-01" });
    const bonus = await addSupplementaryCycle(owner, data, added, {
      name: "Bonus",
    });
    await scheduleSupplementary(bonus.cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    // Sat 16 Jan 2027, which moves to the Friday.
    await addLiveOffCycle(payGroupId, {
      name: "Retention payment",
      payDate: "2027-01-16",
    });
    const oldBonus = await addSupplementaryCycle(owner, data, added, {
      name: "Old bonus",
    });
    await scheduleSupplementary(oldBonus.cycle, {
      from: "2026-10-01",
      to: "2026-10-01",
    });
    const archivedCycle = await data.archiveSupplementaryCycle(
      legalEntityId,
      payGroupId,
      oldBonus.cycleId,
    );
    if (!archivedCycle.ok) throw new Error(archivedCycle.failure);
    const calledOff = await addLiveOffCycle(payGroupId, {
      name: "Called off",
      payDate: "2027-01-20",
    });
    const archivedOffCycle = await data.archiveOffCycle(payGroupId, calledOff);
    if (!archivedOffCycle.ok) throw new Error(archivedOffCycle.failure);

    for (const found of [
      await find({ payGroup: payGroupId }),
      await find({ legalEntity: legalEntityId }),
    ]) {
      expect(found.total).toBe(5);
      expect(
        found.payDates.map(({ payDate, period, cycle, moved }) => ({
          payDate,
          period,
          cycle,
          moved,
        })),
      ).toEqual([
        { payDate: "2026-12-31", period: "Dec 2026" },
        {
          payDate: "2026-12-31",
          period: "Oct – Dec 2026",
          cycle: { kind: "supplementary", name: "Bonus" },
        },
        {
          payDate: "2027-01-15",
          cycle: { kind: "off-cycle", name: "Retention payment" },
          moved: expect.stringMatching(/^Moved from Sat 16 Jan \(Saturday/),
        },
        {
          payDate: "2027-01-29",
          period: "Jan 2027",
          moved: expect.stringMatching(/^Moved from Sun 31 Jan \(Sunday/),
        },
        {
          payDate: "2027-03-31",
          period: "Jan – Mar 2027",
          cycle: { kind: "supplementary", name: "Bonus" },
        },
      ]);
    }
  });

  it("leaves out a Pay date that has passed", async () => {
    const { payGroupId } = await addPayGroupIn("ES");
    await schedule(payGroupId);

    vi.setSystemTime(new Date("2027-01-29T08:00:00Z"));
    const found = await find({ payGroup: payGroupId });

    expect(dates(found)).toEqual([
      ["2027-01-29", payGroupId],
      ["2027-02-26", payGroupId],
    ]);
  });

  it("counts coming from the User's own today when given it: a Pay date of their today west of UTC is still coming, and one of their yesterday east of UTC has passed", async () => {
    const { payGroupId } = await addPayGroupIn("SE");
    await schedule(payGroupId);

    // 20:00 on Wed 30 Dec in Bogotá, where 31 Dec's Pay date is tomorrow's.
    vi.setSystemTime(new Date("2026-12-31T01:00:00Z"));
    expect(
      dates(await find({ payGroup: payGroupId, from: "2026-12-30" })),
    ).toEqual([
      ["2026-12-31", payGroupId],
      ["2027-01-29", payGroupId],
      ["2027-02-26", payGroupId],
    ]);

    // 20:00 on Fri 29 Jan in Bogotá: the Pay date is their today's, though
    // it's already Sat 30 Jan in UTC.
    vi.setSystemTime(new Date("2027-01-30T01:00:00Z"));
    expect(dates(await find({ payGroup: payGroupId }))).toEqual([
      ["2027-02-26", payGroupId],
    ]);
    expect(
      dates(await find({ payGroup: payGroupId, from: "2027-01-29" })),
    ).toEqual([
      ["2027-01-29", payGroupId],
      ["2027-02-26", payGroupId],
    ]);

    // 09:00 on Sat 30 Jan in Auckland, where it's still Fri 29 Jan in UTC:
    // the Pay date was their yesterday.
    vi.setSystemTime(new Date("2027-01-29T20:00:00Z"));
    expect(dates(await find({ payGroup: payGroupId }))).toEqual([
      ["2027-01-29", payGroupId],
      ["2027-02-26", payGroupId],
    ]);
    expect(
      dates(await find({ payGroup: payGroupId, from: "2027-01-30" })),
    ).toEqual([["2027-02-26", payGroupId]]);
  });

  it("refuses a `from` that could be no User's today, more than a day from today in UTC, saying what today is, and one that's no date for the model to correct", async () => {
    const { payGroupId } = await addPayGroupIn("DK");
    await schedule(payGroupId);

    for (const from of ["2026-12-09", "2026-12-13", "2027-12-11"]) {
      expect(await run({ payGroup: payGroupId, from })).toEqual({
        status: 200,
        refusal: {
          reason: "refused",
          message:
            "`from` is the User's today, the date on their latest message, which is never more than a day from 2026-12-11, today in UTC. Give that date, or leave `from` out.",
        },
      });
    }
    for (const from of ["2026-12-10", "2026-12-12"]) {
      expect(await run({ payGroup: payGroupId, from })).toMatchObject({
        result: { total: 3 },
      });
    }
    for (const from of ["11 Dec 2026", "2026-02-30", "today"]) {
      expect(await run({ payGroup: payGroupId, from })).toMatchObject({
        status: 200,
        refusal: { reason: "invalid_input" },
      });
    }
  });

  it("says why a Pay date moved, as its Schedule's page does", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "IT");
    await holdCountryYears(owner, "IT", {
      2026: { "San Silvestro": "2026-12-31" },
      2027: {},
    });
    await schedule(payGroupId, { to: "2027-01-01" });

    const found = await find({ payGroup: payGroupId });

    expect(
      found.payDates.map(({ payDate, moved }) => [payDate, moved]),
    ).toEqual([
      ["2026-12-30", "Moved from Thu 31 Dec (San Silvestro: Legal entity, IT)"],
      ["2027-01-29", "Moved from Sun 31 Jan (Sunday: Legal entity, IT)"],
    ]);
  });

  it("returns the Pay dates of every open Pay group of a Legal Entity, and an Archived Pay group's only by its own id", async () => {
    const { payGroupId, legalEntityId } = await addPayGroupIn("DE");
    const midMonth = await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name: "Mid-month",
      rule: { kind: "day-of-month", day: 15, month: "period-month" },
    });
    if (!midMonth.ok) throw new Error(midMonth.failure);
    const old = await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name: "Old monthly",
    });
    if (!old.ok) throw new Error(old.failure);
    await schedule(payGroupId, { to: "2027-01-01" });
    await schedule(midMonth.value.id, { to: "2027-01-01" });
    await schedule(old.value.id, { to: "2026-12-01" });
    const archived = await data.archivePayGroup(legalEntityId, old.value.id);
    if (!archived.ok) throw new Error(archived.failure);

    expect(dates(await find({ legalEntity: legalEntityId }))).toEqual([
      ["2026-12-15", midMonth.value.id],
      ["2026-12-31", payGroupId],
      ["2027-01-15", midMonth.value.id],
      ["2027-01-29", payGroupId],
    ]);
    expect(dates(await find({ payGroup: old.value.id }))).toEqual([
      ["2026-12-31", old.value.id],
    ]);
  });

  it("returns, by an Account, the Pay dates of its Legal Entities' Pay groups and of the Pay groups its Employer of record pays its Workers through", async () => {
    const own = await addAccountPayGroup(owner, data, "NL");
    const eor = await addPayGroupIn("BE");
    const other = await addPayGroupIn("LU");
    await holdCountryYears(owner, "NL", { 2026: {}, 2027: {} });
    await addWorker("Ada Lovelace", {
      payGroupId: eor.payGroupId,
      accountId: own.accountId,
    });
    await addWorker("Grace Hopper", { payGroupId: other.payGroupId });
    for (const { payGroupId } of [own, eor, other]) {
      await schedule(payGroupId, { to: "2026-12-01" });
    }

    const found = await find({ account: own.accountId });

    expect(found.total).toBe(2);
    expect(dates(found).sort()).toEqual(
      [
        ["2026-12-31", own.payGroupId],
        ["2026-12-31", eor.payGroupId],
      ].sort(),
    );
  });

  it("leaves out, by an Account, the Pay dates of another Account's Pay group that pays a Misassigned Worker of it, whom find_paid_workers counts: they come by the Worker's own Pay group", async () => {
    const own = await addAccountPayGroup(owner, data, "DK");
    const others = await addAccountPayGroup(owner, data, "FI");
    for (const country of ["DK", "FI"] as const) {
      await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    }
    await addWorker("Ada Lovelace", {
      payGroupId: own.payGroupId,
      accountId: own.accountId,
    });
    await addWorker("Grace Hopper", {
      payGroupId: others.payGroupId,
      accountId: own.accountId,
    });
    for (const { payGroupId } of [own, others]) {
      await schedule(payGroupId, { to: "2026-12-01" });
    }

    const paid = await entitiesToolsAs(db).run("find_paid_workers", {
      account: own.accountId,
    });
    if (!("result" in paid)) throw new Error(JSON.stringify(paid));
    const { workers } = paid.result as {
      workers: { name: string; payGroup: { id: string } }[];
    };
    expect(workers.map(({ name, payGroup }) => [name, payGroup.id])).toEqual([
      ["Ada Lovelace", own.payGroupId],
      ["Grace Hopper", others.payGroupId],
    ]);

    expect(dates(await find({ account: own.accountId }))).toEqual([
      ["2026-12-31", own.payGroupId],
    ]);
    expect(dates(await find({ payGroup: others.payGroupId }))).toEqual([
      ["2026-12-31", others.payGroupId],
    ]);
  });

  it("refuses unless it's given exactly one of an Account, a Legal Entity or a Pay group, and answers the one refusal for an id that's nothing's", async () => {
    expect(await run({})).toMatchObject({
      status: 200,
      refusal: { reason: "refused" },
    });
    expect(await run({ payGroup: newId() })).toEqual(noSuch("Pay group"));
    expect(await run({ legalEntity: newId() })).toEqual(noSuch("Legal Entity"));
    expect(await run({ account: newId() })).toEqual(noSuch("Account"));
  });

  describe("as a Payroll manager of one Account", () => {
    const as = { grants: payrollManager };

    it("returns their Employer of record's Pay dates only for the Pay groups their Account's Workers are in, saying so, and refuses its other Pay groups", async () => {
      const { payGroupId, legalEntityId } = await addPayGroupIn("PT");
      const other = await data.addPayGroup(legalEntityId, {
        ...monthlyPayGroup,
        name: "Others",
      });
      if (!other.ok) throw new Error(other.failure);
      await addWorker("Ada Lovelace", { payGroupId });
      await addWorker("Grace Hopper", {
        payGroupId: other.value.id,
        accountId: brightside,
      });
      await schedule(payGroupId, { to: "2026-12-01" });
      await schedule(other.value.id, { to: "2026-12-01" });

      const byLegalEntity = await find({ legalEntity: legalEntityId }, as);
      expect(byLegalEntity.note).toBe(
        `${live} This covers only the Pay groups the User can see, which may not be every one.`,
      );
      expect(dates(byLegalEntity)).toEqual([["2026-12-31", payGroupId]]);
      expect(dates(await find({ payGroup: payGroupId }, as))).toEqual([
        ["2026-12-31", payGroupId],
      ]);
      expect(await run({ payGroup: other.value.id }, as)).toEqual(
        noSuch("Pay group"),
      );
    });

    it("refuses another Account, and its Legal Entity and Pay group, as it would ones that don't exist", async () => {
      const { accountId, legalEntityId, payGroupId } = await addAccountPayGroup(
        owner,
        data,
        "AT",
      );

      expect(await run({ account: accountId }, as)).toEqual(noSuch("Account"));
      expect(await run({ legalEntity: legalEntityId }, as)).toEqual(
        noSuch("Legal Entity"),
      );
      expect(await run({ payGroup: payGroupId }, as)).toEqual(
        noSuch("Pay group"),
      );
    });
  });

  it("answers 403 to a User who may not use Entities' Tools", async () => {
    expect(await run({ account: acme }, { grants: {} })).toEqual({
      status: 403,
    });
  });

  it("declares that it carries Holidays' data, as the reasons a Pay date moved name Holidays", async () => {
    const listed = await entitiesToolsAs(db).list();
    expect(
      listed.status === 200 &&
        listed.tools.find(({ name }) => name === "find_pay_dates"),
    ).toMatchObject({ kind: "reads", carriesHolidays: true });
  });

  it("returns 25 Pay dates a page with the exact total, under 16 KB with long names, 26-character ids and every Pay date moved", async () => {
    const { payGroupId, legalEntityId } = await addSchedulablePayGroup(
      owner,
      data,
      "IE",
    );
    const long = (name: string) => name.padEnd(80, " Featherstonehaugh");
    // Every month's last day a Holiday with a long name, and the day before.
    const holidays = (year: number) =>
      Object.fromEntries(
        Array.from({ length: 12 }, (_, month) => {
          const last = new Date(Date.UTC(year, month + 1, 0));
          const before = new Date(Date.UTC(year, month + 1, -1));
          return [
            [long(`Last ${month}`), last.toISOString().slice(0, 10)],
            [long(`Before ${month}`), before.toISOString().slice(0, 10)],
          ];
        }).flat(),
      );
    await holdCountryYears(owner, "IE", {
      2026: holidays(2026),
      2027: holidays(2027),
    });
    const second = await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name: long("Second"),
    });
    if (!second.ok) throw new Error(second.failure);
    await owner
      .updateTable("payGroups")
      .set({ name: long("First") })
      .where("id", "=", payGroupId)
      .execute();
    await owner
      .updateTable("legalEntities")
      .set({ legalName: long("Payroll") })
      .where("id", "=", legalEntityId)
      .execute();
    await schedule(payGroupId, { to: "2027-12-01" });
    await schedule(second.value.id, { to: "2027-12-01" });

    const found = await find({ legalEntity: legalEntityId });

    expect(found).toMatchObject({ total: 26, page: 1, pages: 2 });
    expect(found.payDates).toHaveLength(25);
    for (const { moved, payGroup, legalEntity } of found.payDates) {
      expect(moved).toMatch(/^Moved from .+Last \d+ Featherstonehaugh/);
      expect(payGroup.id).toHaveLength(26);
      expect(payGroup.name).toHaveLength(80);
      expect(legalEntity.legalName).toHaveLength(80);
    }
    expect(found.bytes).toBeGreaterThan(10 * 1024);
    expect(found.bytes).toBeLessThan(16 * 1024);
    expect(
      (await find({ legalEntity: legalEntityId, page: 2 })).payDates,
    ).toHaveLength(1);
  });
});
