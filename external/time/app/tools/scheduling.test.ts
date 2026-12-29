// @vitest-environment node
import type { Proposed } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver, type WaitingPeriod } from "../lib/policies.ts";
import type { SchedulingRule } from "../lib/scheduling.ts";
import {
  leaveOnly,
  resultOf as shared,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { getMyTimeOff } from "./get-my-time-off.ts";
import { getWorkerLeave } from "./get-worker-leave.ts";

// What the Balance Tools and request_leave say of Scheduling rules (ADR
// 0099): Denmark's, 3 weeks in one go between 1 May and 30 September,
// at least 1 week in one Block, 3 months' notice for the 3 weeks and 1
// month otherwise, its Leave year from 1 September; and France's, 2 weeks
// in one go between 1 May and 31 October and at most 4 weeks in one
// Block, its Leave year the Default's, the calendar year; and in Belgium
// France's after a Waiting period of 6 months. Every Worker
// works Monday to Friday, in Countries with no Holidays on the days looked
// at, but for the Netherlands' Christmas Day: its Policy asks for a total, 4
// weeks in the Leave year.

const fixtures = await toolFixtures();
const { policies, aWorker, toolsForOwner, toolsFor } = fixtures;

const summerId = "01JREQUIREMENT0000000000DK";
const denmark: SchedulingRule[] = [
  {
    kind: "requirement",
    id: summerId,
    length: { amount: 3, unit: "weeks" },
    season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
  },
  { kind: "shortestBlock", length: { amount: 1, unit: "weeks" } },
  { kind: "notice", length: { amount: 3, unit: "months" }, tiedTo: summerId },
  { kind: "notice", length: { amount: 1, unit: "months" } },
];
const france: SchedulingRule[] = [
  {
    kind: "requirement",
    id: "01JREQUIREMENT0000000000FR",
    length: { amount: 2, unit: "weeks" },
    season: { from: { day: 1, month: 5 }, to: { day: 31, month: 10 } },
  },
  { kind: "mostInOneBlock", length: { amount: 4, unit: "weeks" } },
];

/** The sentence each Balance Tool's description gains. */
const schedulingRule =
  "`scheduling` holds the rules on when and in what shape this leave is taken: a Requirement `notYetBooked` is still to plan; a broken Limit is allowed, with a warning, and never refused. Word each rule only as its `rule` gives it, as \"the rule\", and never say whose rule it is: not the Policy's, the Type's, an employer's, a law's or a country's. Propose no dates to meet a Requirement.";

const brokenNote =
  "Some Time off breaks a Limit, not agreed: each is in its Balance's `scheduling.brokenLimits`, with its `rule` and its `link`. Say so, wording the rule only as its `rule` gives it, as \"the rule\", and never whose it is, not the Policy's, the Type's, an employer's, a law's or a country's: that's allowed, with a warning, and never refused. Link to it only by its `link`, exactly as given, as a Markdown link's target: never build a link or change one, for it or any other request.";

let ferie = "";
let conges = "";
let verlof = "";
let plain = "";
let jaarverlof = "";

/** Offers a Type of its own in `country`'s Policy, with `rules`. */
async function offeredIn(
  country: "BE" | "DK" | "FR" | "NL",
  name: string,
  rules: SchedulingRule[],
  {
    leaveYear,
    waitingPeriod,
  }: {
    leaveYear?: { day: number; month: number };
    waitingPeriod?: WaitingPeriod;
  } = {},
) {
  const type = await policies.addType({ name, family: "leave" });
  if (!type.ok) throw new Error(`${name} was refused`);
  const policy = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!policy.ok) throw new Error(`${country}'s Policy was refused`);
  if (leaveYear) await policies.setLeaveYear(policy.value.id, leaveYear);
  await policies.setPolicyType(
    policy.value.id,
    type.value.id,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: noCarryOver,
        schedulingRules: rules,
        ...(waitingPeriod && { waitingPeriod }),
      },
    },
    setUpDay,
  );
  return type.value.id;
}

beforeAll(async () => {
  ferie = await offeredIn("DK", "Ferie", denmark, {
    leaveYear: { day: 1, month: 9 },
  });
  verlof = await offeredIn("BE", "Verlof", france, {
    waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
  });
  conges = await offeredIn("FR", "Congés payés", france);
  jaarverlof = await offeredIn("NL", "Jaarverlof", [
    { kind: "total", id: "four-weeks", length: { amount: 4, unit: "weeks" } },
  ]);
  plain = (
    await fixtures.offered("Annual leave", "leave", {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    })
  ).id;
});

/** A Worker in `country`, with their Start date if given. */
async function aWorkerIn(
  country: "BE" | "DK" | "FR" | "NL" | "TO",
  startDate?: string,
) {
  const worker = await aWorker();
  await fixtures.owner
    .updateTable("workerCopies")
    .set({ country, ...(startDate && { startDate }) })
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

/** `worker`'s Leave of `typeId` from `firstDay` to `lastDay`, asked for `on`. */
const asked = (
  worker: Worker,
  typeId: string,
  firstDay: string,
  lastDay: string,
  on: string,
) => fixtures.added(worker, { typeId, firstDay, lastDay }, on);

interface Result {
  note?: string;
  balances: { items: Record<string, unknown>[] };
}

/** `get_my_time_off`'s result for `worker` on `today`. */
const myTimeOff = (worker: Worker, today: string) =>
  shared<Result>(toolsForOwner(worker, today).run("get_my_time_off", {}));

/** `get_worker_leave`'s result for `worker`'s Approver on `today`. */
const workerLeave = (worker: Worker, today: string) =>
  shared<Result>(
    toolsFor([worker], today).run("get_worker_leave", { worker: worker.id }),
  );

/** The Balance of `typeId` in a result. */
const balanceOf = (result: Result, typeId: string) =>
  result.balances.items.find((balance) => balance.typeId === typeId);

/** The Requirements of the Balance of `typeId` in a result. */
const requirementsIn = (result: Result, typeId: string) =>
  (balanceOf(result, typeId) as { scheduling: { requirements: object[] } })
    .scheduling.requirements;

/** What `request_leave` would put on its card. */
async function summaryOf(
  worker: Worker,
  input: Record<string, unknown>,
  today: string,
) {
  const answered = await toolsForOwner(worker, today).run(
    "request_leave",
    input,
    { step: "propose" },
  );
  if (answered.status !== 200 || !("proposal" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return (answered.proposal as Proposed).summary;
}

describe("the Balance Tools' scheduling", () => {
  it("says in each description what `scheduling` holds", () => {
    expect(getMyTimeOff.description).toContain(schedulingRule);
    expect(getWorkerLeave.description).toContain(schedulingRule);
  });

  it("leaves `scheduling` out of a Balance of a Type without Scheduling rules", async () => {
    const worker = await aWorkerIn("TO");

    const result = await myTimeOff(worker, "2026-05-14");

    expect(balanceOf(result, plain)).toBeDefined();
    expect(balanceOf(result, plain)).not.toHaveProperty("scheduling");
    expect(result).not.toHaveProperty("note");
  });

  it("gives a Requirement not yet booked, in the card's words, with no note while its last start is far off", async () => {
    const worker = await aWorkerIn("DK");

    const result = await myTimeOff(worker, "2026-05-14");

    expect(balanceOf(result, ferie)).toMatchObject({
      scheduling: {
        requirements: [
          {
            rule: "3 weeks in one go between 1 May and 30 Sep",
            state: "notYetBooked",
          },
        ],
        brokenLimits: [],
      },
    });
    expect(result).not.toHaveProperty("note");
  });

  it("gives the Block that books a Requirement, and the Limit it breaks with its rule worded as the card words it, with a note while it isn't agreed", async () => {
    const worker = await aWorkerIn("DK");
    // Monday 1 to Friday 19 June, asked for on 14 May: 3 weeks, with less
    // than 3 months' notice.
    const summer = await asked(
      worker,
      ferie,
      "2026-06-01",
      "2026-06-19",
      "2026-05-14",
    );

    const result = await myTimeOff(worker, "2026-05-14");

    expect(balanceOf(result, ferie)).toMatchObject({
      scheduling: {
        requirements: [
          {
            rule: "3 weeks in one go between 1 May and 30 Sep",
            state: "booked",
            booked: { firstDay: "2026-06-01", lastDay: "2026-06-19" },
          },
        ],
        brokenLimits: [
          {
            firstDay: "2026-06-01",
            lastDay: "2026-06-19",
            state: "requested",
            rule: "3 months’ notice for the 3 weeks between 1 May and 30 Sep",
            agreed: false,
            link: `/time/my-time-off/2025?timeoff=${summer.id}`,
          },
        ],
      },
    });
    expect(result.note).toBe(brokenNote);
  });

  it("names no broken Limit in the note once it's agreed", async () => {
    const worker = await aWorkerIn("FR");
    // Monday 3 August to Friday 4 September: 5 weeks, approved.
    const summer = await asked(
      worker,
      conges,
      "2026-08-03",
      "2026-09-04",
      "2026-05-14",
    );
    await fixtures.approved(worker, summer.id, "2026-05-15");

    const result = await myTimeOff(worker, "2026-05-20");

    expect(balanceOf(result, conges)).toMatchObject({
      scheduling: {
        requirements: [{ state: "booked" }],
        brokenLimits: [
          {
            firstDay: "2026-08-03",
            lastDay: "2026-09-04",
            state: "approved",
            rule: "At most 4 weeks in one Block",
            agreed: true,
          },
        ],
      },
    });
    expect(result).not.toHaveProperty("note");
  });

  it("says a Requirement is still to book within 28 days of the last day its Block could start, and gives the year before's while its Season runs on", async () => {
    const worker = await aWorkerIn("DK");

    // Thursday 3 September 2026, in the Leave year from 1 September: the
    // summer of the year to 31 August is open to 30 September, and 15
    // Working days back from it is Thursday 10 September.
    const result = await myTimeOff(worker, "2026-09-03");

    expect(balanceOf(result, ferie)).toMatchObject({
      scheduling: {
        requirements: [
          {
            rule: "3 weeks in one go between 1 May and 30 Sep",
            state: "notYetBooked",
            season: { firstDay: "2026-05-01", lastDay: "2026-09-30" },
          },
          {
            rule: "3 weeks in one go between 1 May and 30 Sep",
            state: "notYetBooked",
            season: { firstDay: "2027-05-01", lastDay: "2027-09-30" },
          },
        ],
      },
    });
    for (const requirement of requirementsIn(result, ferie)) {
      expect(requirement).not.toHaveProperty("forLeaveYearEnding");
    }
    expect(result.note).toBe(
      "3 weeks in one go, 1 May–30 Sep 2026, is not yet booked, and the last day a Block could start and still meet it is 2026-09-10: say it's still to book, never whose rule it is, and propose no dates.",
    );
  });

  it("gives a Requirement cut down by the Start date, with what it was cut down from", async () => {
    // From Wednesday 1 July: 184 of the year's 365 days, so 2 weeks is
    // 10 days cut down to 5.
    const worker = await aWorkerIn("FR", "2026-07-01");

    const result = await myTimeOff(worker, "2026-07-01");

    expect(balanceOf(result, conges)).toMatchObject({
      scheduling: {
        requirements: [
          {
            rule: "5 days in one go between 1 May and 31 Oct",
            state: "notYetBooked",
            cutDownFrom: "2 weeks",
          },
        ],
      },
    });
  });

  it("names the Leave year before where its Requirement alone shows, with no Season's dates", async () => {
    const worker = await aWorkerIn("DK");
    // Leaving in October, before the next summer.
    await fixtures.owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-10-15" })
      .where("id", "=", worker.id)
      .execute();

    const result = await myTimeOff(worker, "2026-09-03");

    expect(requirementsIn(result, ferie)).toEqual([
      {
        rule: "3 weeks in one go between 1 May and 30 Sep",
        state: "notYetBooked",
        forLeaveYearEnding: "2026-08-31",
      },
    ]);
    expect(result.note).toContain(
      "3 weeks in one go between 1 May and 30 Sep, for the Leave year to 2026-08-31, is not yet booked",
    );
  });

  it("gives a Requirement cut down by a Waiting period in which nothing is earned", async () => {
    // From 1 January, so earning from 1 July: 184 of the year's 365 days.
    const worker = await aWorkerIn("BE", "2026-01-01");

    const result = await myTimeOff(worker, "2026-07-01");

    expect(requirementsIn(result, verlof)).toEqual([
      {
        rule: "5 days in one go between 1 May and 31 Oct",
        state: "notYetBooked",
        cutDownFrom: "2 weeks",
      },
    ]);
  });

  it("gives a total, how much of it is booked and still to book while it's partly booked, and then neither", async () => {
    const worker = await aWorkerIn("NL");

    expect(requirementsIn(await myTimeOff(worker, "2026-05-14"), jaarverlof))
      // Nothing booked yet.
      .toEqual([{ rule: "4 weeks in the Leave year", state: "notYetBooked" }]);

    // Monday 1 to the morning of Wednesday 17 June: 12.5 days.
    await fixtures.added(
      worker,
      {
        typeId: jaarverlof,
        firstDay: "2026-06-01",
        lastDay: "2026-06-17",
        endsMorning: true,
      },
      "2026-05-14",
    );
    const partly = [
      {
        rule: "4 weeks in the Leave year",
        state: "notYetBooked",
        partlyBooked: { booked: "2.5 weeks", stillToBook: "1.5 weeks" },
      },
    ];
    const mine = await myTimeOff(worker, "2026-05-14");
    expect(requirementsIn(mine, jaarverlof)).toEqual(partly);
    expect(mine).not.toHaveProperty("note");
    const theirs = await workerLeave(worker, "2026-05-14");
    expect(requirementsIn(theirs, jaarverlof)).toEqual(partly);

    // Monday 3 to Wednesday 12 August: the 7.5 days missing, and half more.
    await asked(worker, jaarverlof, "2026-08-03", "2026-08-12", "2026-05-14");
    expect(
      requirementsIn(await myTimeOff(worker, "2026-05-14"), jaarverlof),
    ).toEqual([{ rule: "4 weeks in the Leave year", state: "booked" }]);
  });

  it("says all of a total is still to book within 28 days of the last day it would fit, and not after it", async () => {
    const worker = await aWorkerIn("NL");
    const noteOn = async (today: string) =>
      (await myTimeOff(worker, today)).note;

    // The last 20 Working days of 2026, Christmas Day none, start on
    // Thursday 3 December.
    expect(await noteOn("2026-11-04")).toBeUndefined();
    const note =
      "4 weeks in the Leave year is not all booked: 4 weeks is still to book, in however many pieces, and the last day it could start and still fit is 2026-12-03. Say how much is still to book, never whose rule it is, and propose no dates.";
    expect(await noteOn("2026-11-05")).toBe(note);
    expect(await noteOn("2026-12-03")).toBe(note);
    expect(await noteOn("2026-12-04")).toBeUndefined();
  });

  it("goes by what's missing of a total around their other Time off, of any Type, for the Worker and their Approver alike", async () => {
    const worker = await aWorkerIn("NL");
    // 12.5 days of the 20, so 7.5 are missing.
    await fixtures.added(
      worker,
      {
        typeId: jaarverlof,
        firstDay: "2026-06-01",
        lastDay: "2026-06-17",
        endsMorning: true,
      },
      "2026-05-14",
    );
    // The last 4 Working days of the year, of another Type: 8 free ones back
    // from Christmas Eve start on Tuesday 15 December, not Monday the 21st.
    await asked(worker, plain, "2026-12-28", "2026-12-31", "2026-05-14");

    expect(await myTimeOff(worker, "2026-11-16")).not.toHaveProperty("note");
    const note =
      "4 weeks in the Leave year is not all booked: 1.5 weeks is still to book, in however many pieces, and the last day it could start and still fit is 2026-12-15. Say how much is still to book, never whose rule it is, and propose no dates.";
    expect((await myTimeOff(worker, "2026-11-17")).note).toBe(note);
    expect((await workerLeave(worker, "2026-11-17")).note).toBe(
      `${leaveOnly} ${note}`,
    );
    expect(await myTimeOff(worker, "2026-12-16")).not.toHaveProperty("note");
  });

  it("counts a total cut down by the Start date in weeks still, with what it was cut down from", async () => {
    // From Wednesday 1 July: 184 of the year's 365 days, so 4 weeks is 20
    // days cut down to 10, 2 weeks: the year's last 10 start on Thursday 17 December.
    const worker = await aWorkerIn("NL", "2026-07-01");

    const result = await myTimeOff(worker, "2026-12-01");

    expect(requirementsIn(result, jaarverlof)).toEqual([
      {
        rule: "2 weeks in the Leave year",
        state: "notYetBooked",
        cutDownFrom: "4 weeks",
      },
    ]);
    expect(result.note).toContain(
      "2 weeks is still to book, in however many pieces, and the last day it could start and still fit is 2026-12-17",
    );
  });

  it("tells an Approver that approving a request breaking a Limit agrees to it, decided in Time", async () => {
    const worker = await aWorkerIn("FR");
    const summer = await asked(
      worker,
      conges,
      "2026-08-03",
      "2026-09-04",
      "2026-05-14",
    );

    const result = await workerLeave(worker, "2026-05-20");

    expect(balanceOf(result, conges)).toMatchObject({
      scheduling: {
        brokenLimits: [
          {
            firstDay: "2026-08-03",
            lastDay: "2026-09-04",
            state: "requested",
            rule: "At most 4 weeks in one Block",
            agreed: false,
            link: `/time/team/${worker.id}/time-off/2026?timeoff=${summer.id}`,
          },
        ],
      },
    });
    expect(result.note).toBe(
      [
        leaveOnly,
        brokenNote,
        "Approving a request that breaks a Limit agrees to it, and it's decided in Time, at that request's own `link`, never by you.",
      ].join(" "),
    );
  });
});

describe("request_leave's card", () => {
  it("says when it meets a total, with what's booked already, and nothing while it doesn't", async () => {
    const worker = await aWorkerIn("NL");
    // Monday 2 to Friday 13 March: 10 of the 20 days.
    await asked(worker, jaarverlof, "2026-03-02", "2026-03-13", "2026-02-02");

    const summary = await summaryOf(
      worker,
      { typeId: jaarverlof, firstDay: "2026-06-01", lastDay: "2026-06-12" },
      "2026-05-14",
    );
    const short = await summaryOf(
      worker,
      { typeId: jaarverlof, firstDay: "2026-06-01", lastDay: "2026-06-11" },
      "2026-05-14",
    );

    expect(summary).toMatch(/ Meets 4 weeks in the Leave year\.$/);
    expect(short).not.toMatch(/Meets/);
  });

  it("adds the Requirement it meets and the Limit it breaks, as the form says them", async () => {
    const worker = await aWorkerIn("DK");

    const summary = await summaryOf(
      worker,
      { typeId: ferie, firstDay: "2026-06-01", lastDay: "2026-06-19" },
      "2026-05-14",
    );

    expect(summary).toMatch(
      / Meets 3 weeks in one go between 1 May and 30 Sep\. 1–19 Jun is asked for 2 weeks and 4 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep\.$/,
    );
  });

  it("puts a broken Limit after more than is left", async () => {
    const worker = await aWorkerIn("FR");

    // Monday 3 August to Friday 11 September: 6 weeks, 30 days of 25.
    const summary = await summaryOf(
      worker,
      { typeId: conges, firstDay: "2026-08-03", lastDay: "2026-09-11" },
      "2026-05-14",
    );

    expect(summary).toMatch(
      / Meets 2 weeks in one go between 1 May and 31 Oct\. That’s 5 days more Congés payés than is left\. 3 Aug – 11 Sep is 6 weeks in one Block, more than 4 weeks\.$/,
    );
  });

  it("adds nothing for a Type without Scheduling rules", async () => {
    const worker = await aWorkerIn("TO");

    const summary = await summaryOf(
      worker,
      { typeId: plain, firstDay: "2026-06-01", lastDay: "2026-06-19" },
      "2026-05-14",
    );

    expect(summary).not.toMatch(/Meets|Block|notice/);
  });
});
