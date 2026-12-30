// @vitest-environment node
import type { TimeEvent } from "@poc/events";
import { type MemoryPublisher, memoryPublisher } from "@poc/events/server";
import { FgaUnavailable } from "@poc/fga";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import { type Proposed, resultBytes, resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { createTimeOffData } from "../data/time-off.server.ts";
import {
  type ArrivalSetting,
  doesNotCount,
  noCarryOver,
  unlimited,
} from "../lib/policies.ts";
import {
  authorOf,
  ownerGrants,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { timeToolsAs } from "../test/tools.ts";

const {
  db,
  owner,
  time,
  policies,
  offered,
  aWorker,
  onAccountWith,
  toolsForOwner,
} = await toolFixtures();

/** Acme Construction Ltd, in the UK, and its Monthly Pay group. */
const acmeLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";
const acmeLtdMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";

// A Monday.
const today = "2026-06-15";

interface AskedAs {
  grants?: Grants;
  on?: string;
  published?: MemoryPublisher<TimeEvent>;
}

const as = (worker: Worker, { grants, on = today, published }: AskedAs = {}) =>
  toolsForOwner(worker, on, { grants, published });

const proposed = (worker: Worker, input: unknown, asking?: AskedAs) =>
  as(worker, asking).run("request_leave", input, { step: "propose" });

async function proposalOf(ran: ReturnType<typeof proposed>): Promise<Proposed> {
  const answered = await ran;
  if (answered.status !== 200 || !("proposal" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.proposal;
}

/** The refusal's message, of a call that was refused. */
async function refusalOf(ran: ReturnType<typeof proposed>) {
  const answered = await ran;
  if (answered.status !== 200 || !("refusal" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.refusal;
}

/** `request_leave` done with `input` for `worker`, under `key`. */
const confirmed = (
  worker: Worker,
  input: unknown,
  { key, fingerprint }: { key: string; fingerprint: string },
  asking?: AskedAs,
) =>
  as(worker, asking).run("request_leave", input, {
    step: "do",
    key,
    fingerprint,
  });

/** `worker`'s Time off in 2026, as `get_my_time_off` gives it them. */
async function timeOffShown(worker: Worker, year = 2026) {
  const answered = await as(worker).run("get_my_time_off", { year });
  if (answered.status !== 200 || !("result" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return (
    answered.result as {
      timeOff: { total: number; items: Record<string, unknown>[] };
    }
  ).timeOff;
}

/** How many rows each table a request writes to holds. */
async function written() {
  const count = async (
    table:
      | "timeOff"
      | "timeOffDays"
      | "history"
      | "outbox"
      | "toolKeys"
      | "arrivals"
      | "carryOvers",
  ) =>
    Number(
      (
        await owner
          .selectFrom(table)
          .select(({ fn }) => fn.countAll().as("rows"))
          .executeTakeFirstOrThrow()
      ).rows,
    );
  return {
    timeOff: await count("timeOff"),
    timeOffDays: await count("timeOffDays"),
    history: await count("history"),
    outbox: await count("outbox"),
    toolKeys: await count("toolKeys"),
    arrivals: await count("arrivals"),
    carryOvers: await count("carryOvers"),
  };
}

let nextKey = 0;
/** A call's key, as the Shell sends one: a Proposal's id. */
const aKey = () =>
  `01KH0000000000000000KEY${String((nextKey += 1)).padStart(3, "0")}`;

const maternitySetting: ArrivalSetting = {
  unit: "weeks",
  allowance: 52,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
  mostBlocks: 1,
};

let annual: { id: string };
let study: { id: string };
let sickness: { id: string };
let maternity: { id: string };
let accrued: { id: string };
let bereavement: { id: string };

beforeAll(async () => {
  bereavement = await offered("Bereavement leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "occasion",
      unit: "days",
      proRate: false,
      gives: { allowance: 5, deadline: null, mostBlocks: null },
    },
  });
  annual = await offered("Annual leave", "leave", {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  study = await offered("Study leave", "leave", {
    approval: false,
    backdating: "none",
    counting: doesNotCount,
  });
  maternity = await offered("Maternity leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: { per: "arrival", ...maternitySetting },
  });
  accrued = await offered("Accrued leave", "leave", {
    approval: true,
    backdating: "none",
    counting: {
      per: "leaveYear",
      allowance: 12,
      accrual: "monthly",
      carryOver: noCarryOver,
    },
  });
  sickness = await offered("Sickness", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  });
});

const twoDays = { firstDay: "2026-07-07", lastDay: "2026-07-08" };

describe("request_leave, proposing", () => {
  it("says what it would ask for, in Time's words, with what it leaves, and writes nothing", async () => {
    const worker = await aWorker();
    const published = memoryPublisher<TimeEvent>();
    const before = await written();

    const proposal = await proposalOf(
      proposed(
        worker,
        { typeId: annual.id, firstDay: "2026-07-07", lastDay: "2026-07-08" },
        { published },
      ),
    );

    expect(proposal).toEqual({
      action: "Request Leave",
      summary:
        "Annual leave, Tue 7 to Wed 8 Jul, 2 days. Needs approval from a Workforce manager, an HR manager, the Account Owner or the HR team. Leaves 23 days of Annual leave in the Leave year to 31 Dec 2026.",
      fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      link: "/time/my-time-off/2026",
    });
    expect(await written()).toEqual(before);
    expect(published.published).toEqual([]);
    expect(await timeOffShown(worker)).toEqual({ total: 0, items: [] });
  });

  it("declares that it carries Holidays' data, as its summary names each Holiday it passes over", async () => {
    const listed = await as(await aWorker()).list();

    expect(listed).toMatchObject({
      status: 200,
      tools: expect.arrayContaining([
        expect.objectContaining({
          name: "request_leave",
          kind: "acts",
          carriesHolidays: true,
        }),
      ]),
    });
  });

  it("warns, and still proposes, when it's more than is left", async () => {
    const worker = await aWorker();

    // 26 Working days, of an Allowance of 25.
    const proposal = await proposalOf(
      proposed(worker, {
        typeId: annual.id,
        firstDay: "2026-07-06",
        lastDay: "2026-08-10",
      }),
    );

    expect(proposal.summary).toBe(
      "Annual leave, Mon 6 Jul to Mon 10 Aug, 26 days. Not counted: 10 weekend days. Needs approval from a Workforce manager, an HR manager, the Account Owner or the HR team. Leaves Annual leave 1 day over in the Leave year to 31 Dec 2026. That’s 1 day more Annual leave than is left.",
    );
  });

  it("warns, and still proposes and adds, when it goes beyond what will have been earned", async () => {
    const worker = await aWorker();
    // Two weeks in July, of 1 a month: 6 earned by the end of June, and
    // July's share counts only from 31 Jul.
    const input = {
      typeId: accrued.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-17",
    };
    const proposal = await proposalOf(proposed(worker, input));

    expect(proposal.summary).toBe(
      "Accrued leave, Mon 6 to Fri 17 Jul, 10 days. Not counted: 2 weekend days. Needs approval from a Workforce manager, an HR manager, the Account Owner or the HR team. Leaves 2 days of Accrued leave in the Leave year to 31 Dec 2026. That’s 4 days more Accrued leave than will have been earned by 17 Jul.",
    );
    await resultOf(
      confirmed(worker, input, {
        key: aKey(),
        fingerprint: proposal.fingerprint,
      }),
    );
    expect((await timeOffShown(worker)).items).toMatchObject([
      { typeId: accrued.id, state: "requested", days: 10 },
    ]);
  });

  it("judges leave taken only from the next Leave year by what's expected there, and says nobody can know the year after's", async () => {
    const type = await offered("Next-year leave", "leave", {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 20,
        accrual: "monthly",
        canBeTaken: "nextYear",
        carryOver: {
          ...noCarryOver,
          tiers: [{ cap: unlimited, expiryMonths: 12 }],
        },
      },
    });
    const worker = await aWorker();
    const said = async (firstDay: string, lastDay: string) =>
      (
        await proposalOf(
          proposed(worker, { typeId: type.id, firstDay, lastDay }),
        )
      ).summary;
    const counts =
      "That counts 20 days expected to carry over from 2026, which may change until it ends.";

    const within = await said("2027-07-05", "2027-07-16");
    expect(within).toContain(
      `10 expected to be carried from 2026 (use by 31 Dec): 20 → 10 left ${counts}`,
    );
    expect(within).not.toContain("more Next-year leave than");

    // 25 days.
    expect(await said("2027-07-05", "2027-08-06")).toContain(
      "That’s 5 days more Next-year leave than is expected to be usable by 6 Aug.",
    );
    const far = await said("2028-07-03", "2028-07-07");
    expect(far).toMatch(
      /What there’ll be to take in the Leave year to 31 Dec 2028 isn’t known until 1 Jan 2027\.$/,
    );
  });

  it("says a Half day, a year that isn't this one, and Leave that needs no approval", async () => {
    const worker = await aWorker();

    expect(
      (
        await proposalOf(
          proposed(worker, {
            typeId: study.id,
            firstDay: "2026-07-07",
            lastDay: "2026-07-07",
            endsMorning: true,
          }),
        )
      ).summary,
    ).toBe(
      "Study leave, Tue 7 Jul (morning), 0.5 days. Recorded straight away: nobody needs to approve it.",
    );
    expect(
      await proposalOf(
        proposed(worker, {
          typeId: annual.id,
          firstDay: "2026-12-31",
          lastDay: "2027-01-04",
          startsAfternoon: true,
        }),
      ),
    ).toMatchObject({
      summary: expect.stringMatching(
        /^Annual leave, Thu 31 Dec 2026 \(afternoon\) to Mon 4 Jan 2027, /,
      ),
      link: "/time/my-time-off/2026",
    });
  });

  it("refuses what the form refuses, in the form's words: an overlap, no Working days, days outside employment, a Type not offered", async () => {
    const worker = await aWorker();
    const theirs = createTimeOffData(db, authorOf(worker), memoryPublisher());
    const standing = await theirs.addTimeOff(
      {
        workerId: worker.id,
        typeId: annual.id,
        firstDay: "2026-07-06",
        lastDay: "2026-07-07",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!standing.ok) throw new Error("Refused");
    const before = await written();

    expect(
      await refusalOf(
        proposed(worker, {
          typeId: annual.id,
          firstDay: "2026-07-07",
          lastDay: "2026-07-08",
        }),
      ),
    ).toEqual({
      reason: "refused",
      message:
        "It overlaps your Annual leave, 6 Jul 2026 – 7 Jul 2026 (Requested): change or cancel that first.",
    });
    // A Saturday and a Sunday.
    expect(
      await refusalOf(
        proposed(worker, {
          typeId: annual.id,
          firstDay: "2026-07-11",
          lastDay: "2026-07-12",
        }),
      ),
    ).toEqual({
      reason: "refused",
      message:
        "It has no Working days: every day of it is a weekend day, a Holiday or a Closure.",
    });
    expect(
      (
        await refusalOf(
          proposed(worker, {
            typeId: annual.id,
            firstDay: worker.startDate.replace(/^\d{4}/, "1990"),
            lastDay: "2026-07-20",
          }),
        )
      ).message,
    ).toMatch(/^The Start date is .*: no Time off can fall before it\.$/);
    // Before today, which Annual leave can't be backdated past.
    expect(
      (
        await refusalOf(
          proposed(worker, {
            typeId: annual.id,
            firstDay: "2026-06-11",
            lastDay: "2026-06-11",
          }),
        )
      ).message,
    ).toBe("Annual leave can’t start before 15 Jun 2026.");
    expect(
      (
        await refusalOf(
          proposed(worker, {
            typeId: "01KH0000000000000000NOTYPE",
            firstDay: "2026-07-20",
            lastDay: "2026-07-20",
          }),
        )
      ).message,
    ).toBe("That Type isn’t offered to you any more.");
    expect(await written()).toEqual(before);
  });

  it("refuses Absence and leave for an Arrival, sending the User to My time off", async () => {
    const worker = await aWorker();

    expect(
      await refusalOf(
        proposed(worker, {
          typeId: sickness.id,
          firstDay: "2026-07-07",
          lastDay: "2026-07-07",
        }),
      ),
    ).toEqual({
      reason: "refused",
      message:
        "Absence can’t be asked for through the Assistant. Tell the User so, and that they do it in My time off: give them the link to it, /time/my-time-off/2026",
    });
    expect(
      await refusalOf(
        proposed(worker, {
          typeId: maternity.id,
          firstDay: "2026-07-07",
          lastDay: "2026-07-07",
        }),
      ),
    ).toEqual({
      reason: "refused",
      message:
        "Maternity leave is for an Arrival, which can’t be asked for through the Assistant. Tell the User so, and that they do it in My time off: give them the link to it, /time/my-time-off/2026",
    });
  });

  it("refuses leave counted per Occasion, sending the User to My time off, where the form says who will see what it's for", async () => {
    const worker = await aWorker();
    const before = await written();

    expect(
      await refusalOf(proposed(worker, { typeId: bereavement.id, ...twoDays })),
    ).toEqual({
      reason: "refused",
      message:
        "Bereavement leave can’t be asked for through the Assistant. Tell the User so, and that they do it in My time off, where the form tells them who will see what it’s for: give them the link to it, /time/my-time-off/2026",
    });
    expect(await written()).toEqual(before);
  });

  it("refuses a User who owns no Worker, and takes no dates but real ones", async () => {
    const worker = await aWorker();

    expect(
      (
        await refusalOf(
          proposed(
            worker,
            {
              typeId: annual.id,
              firstDay: "2026-07-07",
              lastDay: "2026-07-08",
            },
            { grants: { "app:time": ["can_use_tools"] } },
          ),
        )
      ).message,
    ).toMatch(/^The User has no Worker of their own/);
    expect(
      (
        await refusalOf(
          proposed(worker, {
            typeId: annual.id,
            firstDay: "next Tuesday",
            lastDay: "2026-07-08",
          }),
        )
      ).reason,
    ).toBe("invalid_input");
  });

  it("tells the model where an id comes from when it sends a Type's name for its id", async () => {
    const worker = await aWorker();

    expect(
      await refusalOf(proposed(worker, { typeId: "Annual leave", ...twoDays })),
    ).toEqual({
      reason: "invalid_input",
      message: expect.stringMatching(
        /typeId[^]*\nAn id comes from the result of a find tool, never from a name: look the record up first, then send its id\.$/,
      ),
    });
  });
});

/** What `ran` answered, of a call that gave a result. */
async function resultOf(ran: ReturnType<typeof confirmed>) {
  const answered = await ran;
  if (answered.status !== 200 || !("result" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered;
}

/** A Change or an Event without what differs between any two writes. */
const shapeOf = (value: unknown, ...ids: string[]) =>
  JSON.parse(
    ids.reduce(
      (json, id, index) => json.replaceAll(id, `<id ${index}>`),
      JSON.stringify(value, (key, each: unknown) =>
        ["id", "at", "createdAt", "updatedAt"].includes(key) ? undefined : each,
      ),
    ),
  ) as unknown;

describe("request_leave, doing", () => {
  it("adds the Leave as the form does, by the User, with the same History and Event, and links to it in My time off", async () => {
    const worker = await aWorker();
    const published = memoryPublisher<TimeEvent>();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint } = await proposalOf(proposed(worker, input));

    const answered = await resultOf(
      confirmed(worker, input, { key: aKey(), fingerprint }, { published }),
    );

    const [added] = (await timeOffShown(worker)).items;
    expect(added).toMatchObject({
      typeId: annual.id,
      state: "requested",
      firstDay: "2026-07-07",
      lastDay: "2026-07-08",
      days: 2,
    });
    expect(answered.result).toEqual({
      note: "The Leave is in My time off now, at this link, where the User can change or withdraw it.",
      link: added!.link,
    });
    expect(added!.link).toMatch(/^\/time\/my-time-off\/2026\?timeoff=\w{26}$/);
    expect(answered.bytes).toBeLessThan(resultLimitBytes);

    // The same days through the form's own function, for another Worker.
    const other = await aWorker();
    const formPublished = memoryPublisher<TimeEvent>();
    const form = createTimeOffData(db, authorOf(other), formPublished);
    const formAdded = await form.addTimeOff(
      {
        workerId: other.id,
        typeId: annual.id,
        ...twoDays,
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!formAdded.ok) throw new Error("Refused");
    const id = added!.link!.toString().split("=")[1]!;
    const theirs = createTimeOffData(db, authorOf(worker), memoryPublisher());
    const mine = await theirs.ownTimeOff(worker.id, id, today);
    const formed = await form.ownTimeOff(other.id, formAdded.value.id, today);
    expect(mine!.history.map(({ by }) => by)).toEqual([authorOf(worker)]);
    expect(
      shapeOf(
        mine!.history,
        id,
        worker.id,
        authorOf(worker).id,
        worker.name,
        worker.email,
      ),
    ).toEqual(
      shapeOf(
        formed!.history,
        formAdded.value.id,
        other.id,
        authorOf(other).id,
        other.name,
        other.email,
      ),
    );
    expect(published.published).toHaveLength(1);
    expect(published.published[0]!.detail.by).toEqual(authorOf(worker));
    expect(
      shapeOf(
        published.published,
        id,
        worker.id,
        authorOf(worker).id,
        worker.name,
        worker.email,
      ),
    ).toEqual(
      shapeOf(
        formPublished.published,
        formAdded.value.id,
        other.id,
        authorOf(other).id,
        other.name,
        other.email,
      ),
    );
    expect(JSON.stringify([mine!.history, published.published])).not.toMatch(
      /assistant|tool/i,
    );
  });

  it("does nothing twice for a key: a repeat answers what the first did, whatever it's sent", async () => {
    const worker = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint } = await proposalOf(proposed(worker, input));
    const key = aKey();
    const first = await resultOf(
      confirmed(worker, input, { key, fingerprint }),
    );
    const after = await written();
    const published = memoryPublisher<TimeEvent>();

    const again = await resultOf(
      confirmed(worker, input, { key, fingerprint }, { published }),
    );
    // A stale fingerprint, as a second tab's would be.
    const stale = await resultOf(
      confirmed(worker, input, { key, fingerprint: "another" }, { published }),
    );

    expect(again.result).toEqual(first.result);
    expect(stale.result).toEqual(first.result);
    expect(await written()).toEqual(after);
    expect(published.published).toEqual([]);
    expect((await timeOffShown(worker)).total).toBe(1);
  });

  it("answers a key only to the User who used it, and refuses another who brings it, adding nothing", async () => {
    const worker = await aWorker();
    const other = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const key = aKey();
    const { fingerprint } = await proposalOf(proposed(worker, input));
    await resultOf(confirmed(worker, input, { key, fingerprint }));
    const after = await written();

    // The other User's own proposal, done under the first User's key.
    const theirs = await proposalOf(proposed(other, input));
    expect(
      await confirmed(other, input, { key, fingerprint: theirs.fingerprint }),
    ).toEqual({
      status: 200,
      refusal: {
        reason: "refused",
        message:
          "Nothing was requested: this card was already used for another request. Ask again for a new card.",
      },
    });

    expect(await written()).toEqual(after);
    expect((await timeOffShown(other)).total).toBe(0);
  });

  it("does nothing, and says what it would do now, when a warning has come to apply since it was proposed", async () => {
    const worker = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint, summary } = await proposalOf(proposed(worker, input));
    expect(summary).toMatch(
      /Leaves 23 days of Annual leave in the Leave year to 31 Dec 2026\.$/,
    );
    // Meanwhile, in My time off, they ask for 24 days in August and September.
    const form = createTimeOffData(db, authorOf(worker), memoryPublisher());
    const meanwhile = await form.addTimeOff(
      {
        workerId: worker.id,
        typeId: annual.id,
        firstDay: "2026-08-03",
        lastDay: "2026-09-03",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!meanwhile.ok) throw new Error("Refused");
    const before = await written();

    const answered = await confirmed(worker, input, {
      key: aKey(),
      fingerprint,
    });

    expect(answered).toEqual({
      status: 200,
      proposal: {
        action: "Request Leave",
        summary:
          "Annual leave, Tue 7 to Wed 8 Jul, 2 days. Needs approval from a Workforce manager, an HR manager, the Account Owner or the HR team. Leaves Annual leave 1 day over in the Leave year to 31 Dec 2026. That’s 1 day more Annual leave than is left.",
        fingerprint: expect.not.stringMatching(fingerprint),
        link: "/time/my-time-off/2026",
      },
    });
    expect(await written()).toEqual(before);
    expect((await timeOffShown(worker)).total).toBe(1);
  });

  it("names the steps the Leave needs, in order, and does nothing once they've changed, but not where one it doesn't need has", async () => {
    const worker = await aWorker();
    const manager = { approvers: [{ kind: "workforce_manager" }] };
    const hr = { approvers: [{ kind: "hr_manager" }, { kind: "hr_team" }] };
    const account = await onAccountWith(worker, [
      manager,
      hr,
      { approvers: [{ kind: "account_owner" }], atLeastDays: 10 },
    ]);
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint, summary } = await proposalOf(proposed(worker, input));
    expect(summary).toContain(
      " Needs approval from a Workforce manager, then an HR manager or the HR team. ",
    );

    await setApprovalWorkflow(owner, account.id, [manager]);
    const before = await written();
    const key = aKey();
    const outOfDate = await proposalOf(
      confirmed(worker, input, { key, fingerprint }),
    );
    expect(outOfDate.summary).toContain(
      " Needs approval from a Workforce manager. ",
    );
    expect(outOfDate.fingerprint).not.toBe(fingerprint);
    expect(await written()).toEqual(before);

    await setApprovalWorkflow(owner, account.id, [manager, hr]);
    expect(
      await resultOf(confirmed(worker, input, { key, fingerprint })),
    ).toMatchObject({
      result: { link: expect.stringContaining("timeoff=") },
    });
  });

  it("does nothing when a Closure has since taken one of its days", async () => {
    const worker = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint } = await proposalOf(proposed(worker, input));
    // Their Legal Entity closes on the Wednesday.
    await owner
      .updateTable("workerCopies")
      .set({ payGroupId: acmeLtdMonthly })
      .where("id", "=", worker.id)
      .execute();
    await owner
      .updateTable("legalEntityCopies")
      .set({
        closures: JSON.stringify([{ date: "2026-07-08", name: "Stocktake" }]),
      })
      .where("id", "=", acmeLtd)
      .execute();
    const before = await written();

    const answered = await confirmed(worker, input, {
      key: aKey(),
      fingerprint,
    });

    expect(answered).toMatchObject({
      status: 200,
      proposal: {
        summary: expect.stringMatching(
          /^Annual leave, Tue 7 to Wed 8 Jul, 1 day\. Not counted: Stocktake \(Closure\)\./,
        ),
      },
    });
    expect(await written()).toEqual(before);
  });

  it("adds nothing when a Closure takes one of its days after the fresh look matched and before the write, and answers what it would do now", async () => {
    const worker = await aWorker();
    const input = {
      typeId: annual.id,
      firstDay: "2026-07-14",
      lastDay: "2026-07-15",
    };
    await owner
      .updateTable("workerCopies")
      .set({ payGroupId: acmeLtdMonthly })
      .where("id", "=", worker.id)
      .execute();
    const { fingerprint, summary } = await proposalOf(proposed(worker, input));
    expect(summary).toMatch(/^Annual leave, Tue 14 to Wed 15 Jul, 2 days\./);
    const theirs = createTimeOffData(db, authorOf(worker), memoryPublisher());
    let before: Awaited<ReturnType<typeof written>> | undefined;
    const racing = timeToolsAs(time, {
      email: worker.email,
      grants: ownerGrants(worker),
      policies,
      timeOff: {
        ...theirs,
        addTimeOff: async (timeOff, on, options) => {
          // The write itself, once Confirm's fresh look has matched: their
          // Legal Entity closes on the Wednesday just before it.
          if (options?.toolKey) {
            const { closures } = await owner
              .selectFrom("legalEntityCopies")
              .select("closures")
              .where("id", "=", acmeLtd)
              .executeTakeFirstOrThrow();
            await owner
              .updateTable("legalEntityCopies")
              .set({
                closures: JSON.stringify([
                  ...closures,
                  { date: "2026-07-15", name: "Inventory" },
                ]),
              })
              .where("id", "=", acmeLtd)
              .execute();
            before = await written();
          }
          return theirs.addTimeOff(timeOff, on, options);
        },
      },
      today,
    });

    const answered = await racing.run("request_leave", input, {
      step: "do",
      key: aKey(),
      fingerprint,
    });

    expect(before).toBeDefined();
    expect(await written()).toEqual(before);
    expect((await timeOffShown(worker)).total).toBe(0);
    expect(answered).toEqual({
      status: 200,
      proposal: {
        action: "Request Leave",
        summary:
          "Annual leave, Tue 14 to Wed 15 Jul, 1 day. Not counted: Inventory (Closure). Needs approval from a Workforce manager, an HR manager, the Account Owner or the HR team. Leaves 24 days of Annual leave in the Leave year to 31 Dec 2026.",
        fingerprint: expect.not.stringMatching(fingerprint),
        link: "/time/my-time-off/2026",
      },
    });
  });

  it("is refused, in the form's words, when it would now overlap, and when the User no longer owns the Worker", async () => {
    const worker = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint } = await proposalOf(proposed(worker, input));

    expect(
      await confirmed(
        worker,
        input,
        { key: aKey(), fingerprint },
        { grants: { "app:time": ["can_use_tools"] } },
      ),
    ).toMatchObject({ status: 200, refusal: { reason: "refused" } });

    const form = createTimeOffData(db, authorOf(worker), memoryPublisher());
    const meanwhile = await form.addTimeOff(
      {
        workerId: worker.id,
        typeId: annual.id,
        firstDay: "2026-07-08",
        lastDay: "2026-07-08",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!meanwhile.ok) throw new Error("Refused");
    const before = await written();

    expect(
      await confirmed(worker, input, { key: aKey(), fingerprint }),
    ).toEqual({
      status: 200,
      refusal: {
        reason: "refused",
        message:
          "It overlaps your Annual leave, 8 Jul 2026 (Requested): change or cancel that first.",
      },
    });
    expect(await written()).toEqual(before);
  });

  it("answers 503, having written nothing, when FGA doesn't answer whether the User owns the Worker", async () => {
    const worker = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint } = await proposalOf(proposed(worker, input));
    const before = await written();
    const grants = ownerGrants(worker);
    const silent = timeToolsAs(time, {
      email: worker.email,
      asker: {
        ...fakeAsker(grants),
        check: async (object, relation) => {
          if (relation === "owner") throw new FgaUnavailable();
          return fakeAsker(grants).check(object, relation);
        },
      },
      policies,
      timeOff: createTimeOffData(db, authorOf(worker), memoryPublisher()),
      today,
    });

    expect(
      await silent.run("request_leave", input, {
        step: "do",
        key: aKey(),
        fingerprint,
      }),
    ).toEqual({ status: 503 });
    expect(await written()).toEqual(before);
  });
});

it("keeps a proposal and a result under the limit with the longest Type name", async () => {
  const worker = await aWorker();
  const long = await offered("字".repeat(80), "leave", {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  const input = {
    typeId: long.id,
    firstDay: "2026-12-31",
    lastDay: "2027-02-12",
    startsAfternoon: true,
    endsMorning: true,
  };

  const proposal = await proposalOf(proposed(worker, input));
  const answered = await resultOf(
    confirmed(worker, input, {
      key: aKey(),
      fingerprint: proposal.fingerprint,
    }),
  );

  expect(resultBytes(proposal)).toBeLessThan(resultLimitBytes);
  expect(answered.bytes).toBeLessThan(resultLimitBytes);
});

describe("request_leave, at its edges", () => {
  it("refuses one day asked for as both its afternoon and its morning, in the form's words", async () => {
    const worker = await aWorker();

    expect(
      await refusalOf(
        proposed(worker, {
          typeId: annual.id,
          firstDay: "2026-07-07",
          lastDay: "2026-07-07",
          startsAfternoon: true,
          endsMorning: true,
        }),
      ),
    ).toEqual({
      reason: "refused",
      message: "One day can be all day, the morning or the afternoon.",
    });
    expect(
      (
        await refusalOf(
          proposed(worker, {
            typeId: annual.id,
            firstDay: "2026-07-08",
            lastDay: "2026-07-07",
          }),
        )
      ).message,
    ).toBe("The last day can’t be before the first.");
  });

  it("refuses an Archived Worker, in the form's words, and writes nothing", async () => {
    const worker = await aWorker();
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", worker.id)
      .execute();
    const before = await written();

    expect(
      await refusalOf(proposed(worker, { typeId: annual.id, ...twoDays })),
    ).toEqual({
      reason: "refused",
      message: "You’re Archived, so no new Time off can be added.",
    });
    expect(await written()).toEqual(before);
  });

  it("adds once when Confirm arrives twice at once with one key, as from two tabs, and answers both what was added", async () => {
    const worker = await aWorker();
    const input = { typeId: annual.id, ...twoDays };
    const { fingerprint } = await proposalOf(proposed(worker, input));
    const key = aKey();
    const before = await written();
    const published = memoryPublisher<TimeEvent>();

    const [one, other] = await Promise.all([
      resultOf(confirmed(worker, input, { key, fingerprint }, { published })),
      resultOf(confirmed(worker, input, { key, fingerprint }, { published })),
    ]);

    expect(other.result).toEqual(one.result);
    expect(await written()).toEqual({
      ...before,
      timeOff: before.timeOff + 1,
      timeOffDays: before.timeOffDays + 2,
      history: before.history + 1,
      toolKeys: before.toolKeys + 1,
    });
    expect(published.published).toHaveLength(1);
    expect((await timeOffShown(worker)).total).toBe(1);
  });
});
