// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { resultLimitBytes } from "@poc/tools";
import { describe, expect, it } from "vitest";

import { createEntitlementsData } from "../data/entitlements.server.ts";
import { addDays, isoWeekdayOf } from "../lib/days.ts";
import type { TypeSettings } from "../lib/policies.ts";
import type { RollingSetting } from "../lib/rolling-setting.ts";
import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import tools from "./tools.json";
import type { Within } from "./within-fields.ts";

// Leave counted per Rolling period (ADR 0103) as the Tools give it: always
// read for today, with every date what's left changes. Never by that name.

const team = await toolFixtures();
const today = "2026-06-15";
const entitlements = createEntitlementsData(
  team.db,
  team.alice,
  memoryPublisher(),
);

/** 5 days in any 12 months, but for what `counting` sets. */
const inAny = (counting: Partial<RollingSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
    ...counting,
  },
});

interface Result {
  note?: string;
  types: { total: number; items: Record<string, unknown>[] };
  balances: { total: number; items: Record<string, unknown>[] };
}
/** What `get_my_time_off` gives `worker`. */
const mine = (worker: Worker, input = {}) =>
  resultOf<Result>(
    team.toolsForOwner(worker, today).run("get_my_time_off", input),
  );
/** `result`'s one Balance of the Type with `id`. */
function balanceOf({ balances }: Result, id: string) {
  const its = balances.items.filter(({ typeId }) => typeId === id);
  expect(its).toHaveLength(1);
  return its[0]!;
}

/** Asks for the days from `firstDay` to `lastDay` for `worker`. */
const askedFor = (
  worker: Worker,
  typeId: string,
  firstDay: string,
  lastDay = firstDay,
) => team.added(worker, { typeId, firstDay, lastDay }, today);

describe("leave counted in any so many months, for its Worker", () => {
  it("is read for today whatever Leave year is asked about, with every date what's left changes, an Adjustment dropping out among them", async () => {
    const carers = await team.offered("Carer’s leave", "leave", inAny());
    const worker = await team.aWorker();
    const taken = await askedFor(worker, carers.id, "2026-03-02", "2026-03-03");
    await team.approved(worker, taken.id, today);
    await askedFor(worker, carers.id, "2026-07-06");
    const adjusted = await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: carers.id,
      date: "2026-06-01",
      unit: "days",
      amount: 1,
      reason: "Long journeys",
    });
    expect(adjusted.ok).toBe(true);

    for (const input of [{}, { year: 2027 }]) {
      const result = await mine(worker, input);
      expect(balanceOf(result, carers.id)).toEqual({
        typeId: carers.id,
        unit: "working days",
        entitlement: 6,
        taken: 2,
        booked: 0,
        awaiting: 1,
        left: 3,
        within: {
          span: "in any 12 months",
          asOf: today,
          changes: {
            total: 4,
            items: [
              // Each day taken comes back 12 months on, and the
              // Adjustment stops counting.
              { on: "2027-03-02", left: 4 },
              { on: "2027-03-03", left: 5 },
              { on: "2027-06-01", left: 4 },
              { on: "2027-07-06", left: 5 },
            ],
          },
        },
      });
      expect(result.note).toContain(`as of today, ${today}`);
      expect(JSON.stringify(result)).not.toMatch(/rolling|Long journeys/i);
    }
  });

  it("running from the first day taken, gives the dates it's in, any that booked leave starts later, and every date between", async () => {
    const care = await team.offered(
      "Care leave",
      "leave",
      inAny({ allowance: 10, runs: "forward" }),
    );
    const worker = await team.aWorker();
    const taken = await askedFor(worker, care.id, "2026-03-02", "2026-03-03");
    await team.approved(worker, taken.id, today);
    await askedFor(worker, care.id, "2027-06-07");

    expect(balanceOf(await mine(worker), care.id)).toMatchObject({
      entitlement: 10,
      taken: 2,
      awaiting: 0,
      left: 8,
      within: {
        span: "in 12 months from the first day taken",
        asOf: today,
        open: { firstDay: "2026-03-02", lastDay: "2027-03-01" },
        later: {
          total: 1,
          items: [{ firstDay: "2027-06-07", lastDay: "2028-06-06", left: 9 }],
        },
        changes: {
          total: 3,
          items: [
            { on: "2027-03-02", left: 10 },
            { on: "2027-06-07", left: 9 },
            { on: "2028-06-07", left: 10 },
          ],
        },
      },
    });
    // Before any is taken, none has started and the whole amount is there.
    expect(balanceOf(await mine(await team.aWorker()), care.id)).toMatchObject({
      left: 10,
      within: {
        open: null,
        later: { total: 0, items: [] },
        changes: { total: 0, items: [] },
      },
    });
  });

  it("says how far over, in minutes for a Type in hours", async () => {
    const hourly = await team.offered(
      "Hourly leave",
      "leave",
      inAny({ unit: "hours", allowance: 480 }),
    );
    const worker = await team.aWorker();
    await askedFor(worker, hourly.id, "2026-07-06", "2026-07-07");

    const balance = balanceOf(await mine(worker), hourly.id);

    expect(balance).toMatchObject({ unit: "minutes", entitlement: 480 });
    expect(balance.left).toBe(480 - (balance.awaiting as number));
    expect(balance.left).toBeLessThan(0);
  });
});

describe("leave counted in any so many months, for an Approver", () => {
  const theirs = (worker: Worker, input = {}) =>
    resultOf<Result>(
      team
        .toolsFor([worker], today)
        .run("get_worker_leave", { worker: worker.id, ...input }),
    );

  it("is given as its Worker is given it, whatever Leave year is asked about", async () => {
    const given = await team.offered("Given leave", "leave", inAny());
    const worker = await team.aWorker();
    await askedFor(worker, given.id, "2026-07-06");

    const own = balanceOf(await mine(worker), given.id);
    expect(own).toMatchObject({ left: 4 });
    for (const input of [{}, { year: 2027 }]) {
      const result = await theirs(worker, input);
      expect(balanceOf(result, given.id)).toEqual(own);
      expect(result.note).toContain(`as of today, ${today}`);
      expect(JSON.stringify(result)).not.toMatch(/rolling/i);
    }
  });

  it("leaves Absence counted so out, as if it weren't there, while its Worker's own Tool gives it", async () => {
    const worker = await team.aWorker();
    const before = await theirs(worker);
    const sick = await team.offered("Paid sickness", "absence", inAny());
    await askedFor(worker, sick.id, "2026-06-08", "2026-06-09");

    expect(await theirs(worker)).toEqual(before);
    expect(balanceOf(await mine(worker), sick.id)).toMatchObject({ left: 3 });
  });
});

describe("request_leave, of leave counted in any so many months", () => {
  /** What `request_leave` answers `worker`, asked for the Type's days. */
  const asking = (
    worker: Worker,
    input: { typeId: string; firstDay: string; lastDay: string },
    step: Parameters<ReturnType<typeof team.toolsForOwner>["run"]>[2] = {
      step: "propose",
    },
  ) => team.toolsForOwner(worker, today).run("request_leave", input, step);
  async function proposalOf(ran: ReturnType<typeof asking>) {
    const answered = await ran;
    if (!("proposal" in answered)) throw new Error(JSON.stringify(answered));
    return answered.proposal as { summary: string; fingerprint: string };
  }

  it("says what could be taken that day and what goes over, and adds it once confirmed", async () => {
    const type = await team.offered("Asked leave", "leave", inAny());
    const worker = await team.aWorker();
    await askedFor(worker, type.id, "2026-03-02", "2026-03-03");
    const input = {
      typeId: type.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-09",
    };

    const { summary, fingerprint } = await proposalOf(asking(worker, input));

    expect(summary).toBe(
      "Asked leave, Mon 6 to Thu 9 Jul, 4 days. Goes to an Approver to approve or decline. On 6 Jul 2026, 3 days could be taken. 1 day over the 5 days given in any 12 months: 9 Jul 2026.",
    );
    expect(
      await asking(worker, input, {
        step: "do",
        key: "01KH0000000000000000KEY001",
        fingerprint,
      }),
    ).toMatchObject({
      status: 200,
      result: { link: expect.stringContaining("/time/my-time-off/2026?") },
    });
    expect(balanceOf(await mine(worker), type.id)).toMatchObject({ left: -1 });
  });

  it("is out of date, with nothing added, once what could be taken changes", async () => {
    const type = await team.offered("Moving leave", "leave", inAny());
    const worker = await team.aWorker();
    const input = {
      typeId: type.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-06",
    };
    const { summary, fingerprint } = await proposalOf(asking(worker, input));
    expect(summary).toMatch(/On 6 Jul 2026, 5 days could be taken\.$/);
    const adjusted = await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: type.id,
      date: today,
      unit: "days",
      amount: 1,
      reason: "Long journeys",
    });
    expect(adjusted.ok).toBe(true);

    const now = await proposalOf(
      asking(worker, input, {
        step: "do",
        key: "01KH0000000000000000KEY002",
        fingerprint,
      }),
    );

    expect(now.summary).toMatch(/On 6 Jul 2026, 6 days could be taken\.$/);
    expect(now.fingerprint).not.toBe(fingerprint);
    expect(balanceOf(await mine(worker), type.id)).toMatchObject({
      awaiting: 0,
    });
  });

  it("running from the first day taken, says how much falls in each and where it starts a new one", async () => {
    const type = await team.offered(
      "Forward leave",
      "leave",
      inAny({ allowance: 10, runs: "forward" }),
    );
    const worker = await team.aWorker();
    await askedFor(worker, type.id, "2027-06-14");

    const { summary } = await proposalOf(
      asking(worker, {
        typeId: type.id,
        firstDay: "2027-03-08",
        lastDay: "2027-03-08",
      }),
    );

    expect(summary).toBe(
      "Forward leave, Mon 8 Mar 2027, 1 day. Goes to an Approver to approve or decline. 1 day in the 12 months 8 Mar 2027 – 7 Mar 2028, leaving 8 days. Starts a new 12 months on 8 Mar 2027, not 14 Jun 2027.",
    );
  });
});

it("is never named as such in any Tool's description", () => {
  expect(JSON.stringify(tools)).not.toMatch(/rolling/i);
});

// Last, as it fills the Default Policy with Types.
describe("their results' size", () => {
  it("stays under 16 KB with every list full, of the longest names, as many dates as fit kept in order", async () => {
    // Every other day for fourteen weeks, each coming back on a date of its own.
    const days = Array.from({ length: 50 }, (_, index) =>
      addDays("2026-07-06", index * 2),
    ).filter((day) => isoWeekdayOf(day) <= 5);
    const alone = await team.offered("Often taken", "leave", inAny());
    const often = await team.aWorker();
    for (const day of days) await askedFor(often, alone.id, day);
    // Room for every date of one Type's, however many.
    const { changes } = balanceOf(await mine(often), alone.id).within as Within;
    expect(changes.total).toBeGreaterThan(25);
    expect(changes.items).toHaveLength(changes.total);

    // Then Types enough to fill it, leave taken of the first two, one of
    // them starting a new week with nearly each day.
    const worker = await team.aWorker();
    await team.longNamed(worker, 400);
    let cutShort = 0;
    for (let index = 0; index < 25; index++) {
      const { id } = await team.offered(
        `${String(index).padStart(2, "0")} ${"字".repeat(77)}`,
        "leave",
        inAny(
          index === 0
            ? { runs: "forward", length: { count: 1, unit: "weeks" } }
            : { runs: index % 2 ? "backward" : "forward" },
        ),
      );
      if (index < 2) {
        for (const day of days.filter((_, nth) => nth % 2 === index)) {
          await askedFor(worker, id, day);
        }
      }
      if (index < 10) continue;
      const answers = await Promise.all([
        team.toolsForOwner(worker, today).run("get_my_time_off", {}),
        team
          .toolsFor([worker], today)
          .run("get_worker_leave", { worker: worker.id }),
      ]);
      for (const ran of answers) {
        if (!("bytes" in ran)) throw new Error("No result");
        expect(ran.bytes).toBeLessThan(resultLimitBytes);
        const { types, balances, note } = await resultOf<Result>(
          Promise.resolve(ran),
        );
        expect(types.items).toHaveLength(Math.min(types.total, 25));
        if (balances.items.length < balances.total) {
          expect(note).toContain(
            `Only ${balances.items.length} of the ${balances.total} Balances are listed`,
          );
        }
        for (const { within } of balances.items) {
          const { total, items } = (within as Within).changes;
          const on = items.map((change) => change.on);
          expect(on).toEqual([...on].sort());
          if (on.length > 0 && on.length < total) cutShort += 1;
        }
      }
    }
    expect(cutShort).toBeGreaterThan(0);
    const full = await mine(worker);
    expect(full.types.items).toHaveLength(25);
    expect(full.balances.items.length).toBeGreaterThan(15);
    expect(full.balances.items.length).toBeLessThan(full.balances.total);
  });
});
