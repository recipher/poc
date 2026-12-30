// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { createWorkingPatternsData } from "../data/working-patterns.server.ts";
import type { OccasionCase } from "../lib/cases.ts";
import {
  doesNotCount,
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { resultOf, toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import tools from "./tools.json";
import { decideAsShown } from "../../db/decide-as-shown.ts";

// Leave for an Occasion (ADR 0103) as the Tools give it: to its own Worker
// by its date, with what's left, and to an Approver by its Type's name
// alone. What it's for is given to nobody.

const team = await toolFixtures();
const today = "2026-06-15";
const secret = "2026-04-23";
let caring: { id: string };
let worker: Worker;
let occasionId: string;

beforeAll(async () => {
  caring = await team.offered("Caring leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "occasion",
      unit: "weeks",
      proRate: false,
      gives: { allowance: 2, deadline: null, mostBlocks: null },
    },
  });
  worker = await team.aWorker();
  const added = await team.added(
    worker,
    {
      typeId: caring.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-12",
      newOccasion: { date: secret },
    },
    today,
  );
  occasionId = added.occasionId!;
});

function saysNothing(result: unknown) {
  const said = JSON.stringify(result);
  expect(said).not.toContain(occasionId);
  expect(said).not.toContain(secret);
  expect(said).not.toMatch(/occasion|\bcase\b/i);
}

describe("leave for an Occasion", () => {
  it.each([
    ["find_team_leave", { from: "2026-07-06", to: "2026-07-17" }, "leave"],
    ["find_leave_requests", {}, "requests"],
  ])("is given by %s with its Type's name", async (tool, input, list) => {
    const result = await resultOf(
      team.toolsFor([worker], today).run(tool, input),
    );

    expect(result[list]).toMatchObject([
      { type: "Caring leave", days: 7, inCalendarDays: true },
    ]);
    saysNothing(result);
  });

  it("is given by get_worker_leave with its Type, marked as having what's left on the page, and no Balance", async () => {
    const result = await resultOf(
      team
        .toolsFor([worker], today)
        .run("get_worker_leave", { worker: worker.id }),
    );

    expect(result).toMatchObject({
      link: `/time/team/${worker.id}/time-off/2026`,
      types: {
        items: [{ id: caring.id, name: "Caring leave", leftInTeam: true }],
      },
      balances: { total: 0 },
      leave: { items: [{ typeId: caring.id, days: 7, inCalendarDays: true }] },
    });
    saysNothing(result);
  });

  it("is in calendar days where its Type counts in them", async () => {
    const marriage = await team.offered("Marriage leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "occasion",
        unit: "calendarDays",
        proRate: false,
        gives: { allowance: 15, deadline: null, mostBlocks: null },
      },
    });
    const married = await team.aWorker();
    await team.added(
      married,
      {
        typeId: marriage.id,
        firstDay: "2026-07-10",
        lastDay: "2026-07-24",
        newOccasion: { date: secret },
      },
      today,
    );
    const items = [{ days: 15, inCalendarDays: true }];

    expect(
      await resultOf(
        team
          .toolsFor([married], today)
          .run("get_worker_leave", { worker: married.id }),
      ),
    ).toMatchObject({ leave: { items } });
    expect(
      await resultOf(
        team.toolsForOwner(married, today).run("get_my_time_off", {}),
      ),
    ).toMatchObject({ timeOff: { items } });
  });

  it("is marked as outside the Balance get_worker_leave gives once its Type counts another way, the same whatever it's for", async () => {
    const lists = ["Moving house", "Death of a parent-in-law"].map((name) => ({
      name,
      allowance: 5,
      deadline: null,
      mostBlocks: null,
    }));
    const given = async (caseName: string) => {
      const turned = await team.offered(
        `Turned leave ${caseName[0]}`,
        "leave",
        {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "occasion",
            unit: "days",
            proRate: false,
            gives: { cases: lists },
          },
        },
      );
      const asker = await team.aWorker();
      await team.added(
        asker,
        {
          typeId: turned.id,
          firstDay: "2026-07-06",
          lastDay: "2026-07-07",
          newOccasion: { date: secret, caseName },
        },
        today,
      );
      const read = async () =>
        resultOf<{
          balances: { items: { typeId: string }[] };
          leave: { items: { days: number; notInBalance?: true }[] };
        }>(
          team
            .toolsFor([asker], today)
            .run("get_worker_leave", { worker: asker.id }),
        );
      // While its Type is `leftInTeam`, there's no Balance to be outside.
      expect((await read()).leave.items[0]).not.toHaveProperty("notInBalance");
      const { id } = await team.policies.defaultPolicy();
      await team.policies.setPolicyType(
        id,
        turned.id,
        {
          approval: true,
          backdating: "unlimited",
          counting: { per: "leaveYear", allowance: 10, carryOver: noCarryOver },
        },
        setUpDay,
      );
      await team.added(
        asker,
        { typeId: turned.id, firstDay: "2026-07-13", lastDay: "2026-07-13" },
        today,
      );
      const result = await read();
      saysNothing(result);
      expect(JSON.stringify(result)).not.toContain(caseName);
      expect(
        result.balances.items.find(({ typeId }) => typeId === turned.id),
      ).toMatchObject({ entitlement: 10, awaiting: 1, left: 9 });
      const cleared = await team.policies.clearPolicyType(
        id,
        turned.id,
        setUpDay,
      );
      expect(cleared.ok).toBe(true);
      return result.leave.items.map(({ days, notInBalance }) => ({
        days,
        notInBalance,
      }));
    };

    const [moving, death] = [
      await given(lists[0]!.name),
      await given(lists[1]!.name),
    ];
    // Latest first.
    expect(moving).toEqual([
      { days: 1, notInBalance: undefined },
      { days: 2, notInBalance: true },
    ]);
    expect(death).toEqual(moving);
  });

  it("isn't named as one in any Tool's description", () => {
    saysNothing(tools);
  });
});

/** One thing on a Type's list, of 3 days unless given. */
const aCase = (
  name: string,
  rest: Partial<OccasionCase> = {},
): OccasionCase => ({
  name,
  allowance: 3,
  deadline: null,
  mostBlocks: null,
  ...rest,
});
/** A Type counted per Occasion in days, but for what `counting` sets. */
const perOccasion = (
  counting: Partial<OccasionSetting> = {},
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 5, deadline: null, mostBlocks: null },
    ...counting,
  },
});
const parent = "Death of a parent-in-law";

interface Mine {
  note?: string;
  types: { items: Record<string, unknown>[] };
  balances: { total: number; items: Record<string, unknown>[] };
  timeOff: { items: Record<string, unknown>[] };
}
/** What `get_my_time_off` gives `worker` on `on`. */
const mine = (worker: Worker, input = {}, on = today) =>
  resultOf<Mine>(team.toolsForOwner(worker, on).run("get_my_time_off", input));
/** `result`'s Balances of the Type with `id`. */
const balancesOf = ({ balances }: Mine, id: string) =>
  balances.items.filter(({ typeId }) => typeId === id);
/** What `result` says the Type with `id` gives. */
const givenOf = ({ types }: Mine, id: string) =>
  types.items.find((type) => type.id === id)!.gives;

describe("a Worker's own leave for an Occasion", () => {
  let family: { id: string };
  beforeAll(async () => {
    family = await team.offered(
      "Family leave",
      "leave",
      perOccasion({
        gives: {
          cases: [
            aCase("Marriage", { allowance: 15 }),
            aCase(parent, {
              deadline: { by: "finish", count: 8, unit: "weeks" },
            }),
            aCase("A birth in the family", { allowance: null }),
          ],
        },
      }),
    );
  });

  /** Asks for the days from `firstDay` for a new Occasion on `date`. */
  const askedFor = (
    worker: Worker,
    date: string,
    [firstDay, lastDay]: [string, string],
    caseName = parent,
  ) =>
    team.added(
      worker,
      {
        typeId: family.id,
        firstDay,
        lastDay,
        newOccasion: { date, caseName },
      },
      today,
    );

  it("has a Balance of its own for each, by its date, never totalled and never saying what it's for", async () => {
    const worker = await team.aWorker();
    const first = await askedFor(worker, "2026-05-04", [
      "2026-05-05",
      "2026-05-06",
    ]);
    await team.approved(worker, first.id, today);
    const second = await askedFor(worker, "2026-06-10", [
      "2026-06-22",
      "2026-06-25",
    ]);
    const third = await askedFor(
      worker,
      "2026-06-30",
      ["2026-06-30", "2026-06-30"],
      "A birth in the family",
    );

    const result = await mine(worker);

    const shared = {
      typeId: family.id,
      unit: "working days",
      link: "/time/my-time-off/2026",
    };
    expect(balancesOf(result, family.id)).toEqual([
      {
        ...shared,
        dated: "2026-06-30",
        entitlement: null,
        taken: 0,
        booked: 0,
        awaiting: 1,
        left: null,
      },
      {
        ...shared,
        dated: "2026-06-10",
        entitlement: 3,
        taken: 0,
        booked: 0,
        awaiting: 4,
        left: -1,
        // Eight weeks, Wednesday 10 June the first day of them.
        deadline: { by: "finish", lastDay: "2026-08-04", passed: false },
      },
      {
        ...shared,
        dated: "2026-05-04",
        entitlement: 3,
        taken: 2,
        booked: 0,
        awaiting: 0,
        left: 1,
        deadline: { by: "finish", lastDay: "2026-06-28", passed: false },
      },
    ]);
    expect(
      result.timeOff.items.map(({ dated, link }) => [dated, link]),
    ).toEqual([
      ["2026-06-30", expect.stringContaining(third.id)],
      ["2026-06-10", expect.stringContaining(second.id)],
      ["2026-05-04", expect.stringContaining(first.id)],
    ]);
    // The list on the Type names each thing on it, and nothing else does.
    const { types, ...rest } = result;
    expect(JSON.stringify(types)).toContain(parent);
    expect(JSON.stringify(rest)).not.toMatch(/Death|birth/);
    for (const { occasionId } of [first, second, third]) {
      expect(JSON.stringify(result)).not.toContain(occasionId);
    }
    expect(JSON.stringify(result)).not.toMatch(/occasion|\bcase\b/i);
  });

  it("is in the Leave years holding its date or its Time off, and in today's while more can be taken", async () => {
    const worker = await team.aWorker();
    // Two left; all used; two left that have lapsed by January; and one
    // dated the year before that's all taken in the next.
    await askedFor(worker, "2026-12-15", ["2026-12-16", "2026-12-16"]);
    await askedFor(worker, "2026-12-14", ["2026-12-17", "2026-12-21"]);
    await askedFor(worker, "2026-10-01", ["2026-10-02", "2026-10-02"]);
    await askedFor(worker, "2026-12-13", ["2027-02-01", "2027-02-03"]);
    const inJanuary = "2027-01-04";
    const dates = async (input = {}, on = inJanuary) =>
      balancesOf(await mine(worker, input, on), family.id).map(
        ({ dated }) => dated,
      );

    expect(await dates()).toEqual(["2026-12-15", "2026-12-13"]);
    // Not the Leave year holding today, so no wider than itself.
    expect(await dates({ year: 2027 }, "2026-12-20")).toEqual(["2026-12-13"]);
    expect(await dates({ year: 2028 })).toEqual([]);
    expect(await dates({ year: 2026 })).toEqual([
      "2026-12-15",
      "2026-12-14",
      "2026-12-13",
      "2026-10-01",
    ]);
    // Linked to the Leave year whose page says what it was for.
    expect(
      balancesOf(await mine(worker, {}, inJanuary), family.id)[0],
    ).toMatchObject({ left: 2, link: "/time/my-time-off/2026" });
  });

  it("has no Balance once all its Time off is Declined, which still has its date", async () => {
    const worker = await team.aWorker();
    const { id } = await askedFor(worker, "2026-06-10", [
      "2026-06-22",
      "2026-06-22",
    ]);
    const declined = await decideAsShown(
      team.approver,
      { id, workerId: worker.id, decision: "declined", reason: "Too busy" },
      today,
    );
    expect(declined.ok).toBe(true);

    const result = await mine(worker);

    expect(balancesOf(result, family.id)).toEqual([]);
    expect(result.timeOff.items).toMatchObject([
      { state: "declined", dated: "2026-06-10" },
    ]);
  });

  it("marks Time off that counts against nothing, and a Balance no more can be taken of, where its Type changed how it counts", async () => {
    const uncounted: TypeSettings = {
      ...perOccasion(),
      counting: doesNotCount,
    };
    const changing = await team.offered("Changing leave", "leave", uncounted);
    const { id: policy } = await team.policies.defaultPolicy();
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: changing.id, firstDay: "2026-07-06", lastDay: "2026-07-06" },
      today,
    );
    await team.policies.setPolicyType(
      policy,
      changing.id,
      perOccasion(),
      setUpDay,
    );
    await team.added(
      worker,
      {
        typeId: changing.id,
        firstDay: "2026-07-07",
        lastDay: "2026-07-07",
        newOccasion: { date: secret },
      },
      today,
    );

    const { timeOff } = await mine(worker);

    expect(
      timeOff.items.map(({ firstDay, dated, countsAgainstNothing }) => ({
        firstDay,
        dated,
        countsAgainstNothing,
      })),
    ).toEqual([
      { firstDay: "2026-07-07", dated: secret },
      { firstDay: "2026-07-06", countsAgainstNothing: true },
    ]);

    await team.policies.setPolicyType(policy, changing.id, uncounted, setUpDay);
    const after = await mine(worker);

    expect(balancesOf(after, changing.id)).toMatchObject([
      { dated: secret, left: 4, takesNoMore: true },
    ]);
    expect(JSON.stringify(after.timeOff)).not.toContain("AgainstNothing");
  });

  it("gives what the Policy gives for each thing on its list, with its Deadline, before there is any", async () => {
    const result = await mine(await team.aWorker());

    expect(givenOf(result, family.id)).toEqual({
      unit: "working days",
      total: 3,
      items: [
        { for: "Marriage", amount: 15 },
        {
          for: parent,
          amount: 3,
          deadline: { by: "finish", within: "8 weeks" },
        },
        { for: "A birth in the family", amount: null },
      ],
    });
    // Two weeks, in one amount with no list.
    expect(givenOf(result, caring.id)).toEqual({
      unit: "calendar days",
      total: 1,
      items: [{ amount: 14 }],
    });
  });

  it("gives a pro-rated amount by today's Working pattern, and says so", async () => {
    const type = await team.offered(
      "Pro-rated leave",
      "leave",
      perOccasion({ proRate: true }),
    );
    const worker = await team.aWorker();
    // Monday and Tuesday, two days of five.
    const pattern = await createWorkingPatternsData(
      team.db,
      team.alice,
      memoryPublisher(),
    ).addPattern(
      {
        workerId: worker.id,
        from: "2026-02-02",
        weeks: 1,
        minutes: [450, 450, 0, 0, 0, 0, 0],
      },
      today,
    );
    expect(pattern.ok).toBe(true);

    expect(givenOf(await mine(worker), type.id)).toEqual({
      unit: "working days",
      proRated: true,
      total: 1,
      items: [{ amount: 2 }],
    });
  });
});

describe("an Approver's Tools", () => {
  it("answer the same whatever the leave is for, its date, and what's left", async () => {
    const type = await team.offered(
      "Compassionate leave",
      "leave",
      perOccasion({
        gives: {
          cases: [
            aCase(parent),
            aCase("A wedding", {
              allowance: 1,
              deadline: { by: "start", count: 1, unit: "weeks" },
              mostBlocks: 1,
            }),
          ],
        },
      }),
    );
    const heardOf = async (caseName: string, date: string) => {
      const worker = await team.aWorker();
      const { id } = await team.added(
        worker,
        {
          typeId: type.id,
          firstDay: "2026-07-06",
          lastDay: "2026-07-08",
          newOccasion: { date, caseName },
        },
        today,
      );
      const tools = team.toolsFor([worker], today);
      const heard = JSON.stringify([
        await resultOf(tools.run("find_leave_requests", {})),
        await resultOf(
          tools.run("find_team_leave", {
            from: "2026-07-01",
            to: "2026-07-31",
          }),
        ),
        await resultOf(tools.run("get_worker_leave", { worker: worker.id })),
      ]);
      // Three rows, so what follows says something.
      expect(heard.split(`timeoff=${id}`)).toHaveLength(4);
      for (const told of [parent, "A wedding", date]) {
        expect(heard).not.toContain(told);
      }
      saysNothing(heard);
      return heard
        .replaceAll(id, "its id")
        .replaceAll(worker.id, "the Worker")
        .replaceAll(worker.name, "their name");
    };

    expect(await heardOf(parent, "2026-07-05")).toBe(
      await heardOf("A wedding", "2025-11-02"),
    );
  });
});

// Last, as it fills the Default Policy with Types.
describe("their results' size", () => {
  it("stays under 16 KB with every list full, of the longest names, long lists cut short with their totals", async () => {
    const cases = Array.from({ length: 50 }, (_, index) =>
      aCase(`${String(index).padStart(2, "0")} ${"字".repeat(77)}`, {
        deadline: { by: "finish", count: 104, unit: "weeks" },
      }),
    );
    const settings = perOccasion({ unit: "calendarDays", gives: { cases } });
    const long = await team.offered("Long list", "leave", settings);
    // Room for one list, of the most it gives.
    const roomy = givenOf(await mine(await team.aWorker()), long.id);
    expect(roomy).toMatchObject({ total: 50 });
    expect((roomy as { items: unknown[] }).items).toHaveLength(25);

    let last = long;
    for (let index = 0; index < 25; index++) {
      last = await team.offered(
        `${String(index).padStart(2, "0")} ${"字".repeat(77)}`,
        "leave",
        settings,
      );
    }
    const worker = await team.aWorker();
    for (let index = 0; index < 26; index++) {
      const date = `2026-${index < 13 ? "08" : "09"}-${(index % 13) + 10}`;
      await team.added(
        worker,
        {
          typeId: last.id,
          firstDay: date,
          lastDay: date,
          newOccasion: { date, caseName: cases[0]!.name },
        },
        today,
      );
    }
    await team.longNamed(worker, 400);

    const own = await team
      .toolsForOwner(worker, today)
      .run("get_my_time_off", {});
    const theirs = await team
      .toolsFor([worker], today)
      .run("get_worker_leave", { worker: worker.id });

    for (const ran of [own, theirs]) {
      if (!("bytes" in ran)) throw new Error("No result");
      expect(ran.bytes).toBeLessThan(resultLimitBytes);
    }
    const result = await resultOf<Mine>(Promise.resolve(own));
    expect(result.types.items).toHaveLength(25);
    expect(result.balances).toMatchObject({ total: 26 });
    // The latest dated of them, as many as fit.
    const kept = result.balances.items.map(({ dated }) => dated);
    expect(kept.length).toBeGreaterThan(5);
    expect(kept[0]).toBe("2026-09-22");
    expect(kept).toEqual([...kept].sort().reverse());
    expect(result.timeOff.items).toHaveLength(25);
    expect(result.types.items.map(({ gives }) => gives)).toContainEqual(
      expect.objectContaining({ total: 50 }),
    );
    expect(result.note).toContain(
      `Only ${kept.length} of the 26 Balances are listed`,
    );
  });
});
