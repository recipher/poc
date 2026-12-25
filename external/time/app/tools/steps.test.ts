// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import type { Steps } from "../lib/steps.ts";
import {
  leaveOnly,
  resultOf,
  toolFixtures,
  type Worker,
} from "../test/tool-fixtures.ts";
import type { ByService } from "./service-fields.ts";

// An Allowance by Steps (ADR 0105) as the Tools give it: the Length of
// service behind it and only the next Step, whichever Leave year is asked
// for. Every Worker started on 6 January 2020, so has 6 years' service in
// 2026, on a Leave year from 1 January.

const team = await toolFixtures();
const today = "2026-06-15";

const every: Steps["list"] = [
  { months: 72, allowance: 26 },
  { months: 84, allowance: 27 },
  { months: 96, allowance: 28.5 },
  { months: 120, allowance: 30 },
];

/** 25 days, then by Step, but for what `counting` sets. */
const byStep = (counting: Record<string, unknown> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: noCarryOver,
    steps: { countFrom: "reachedIn", list: every },
    ...counting,
  },
});

let annual: { id: string };
beforeAll(async () => {
  annual = await team.offered("Annual leave", "leave", byStep());
});

interface Result {
  note?: string;
  balances: { total: number; items: ({ typeId: string } & ByService)[] };
}

/** What `get_my_time_off` gives `worker`. */
const mine = (worker: Worker, input = {}, on = today) =>
  resultOf<Result>(
    team.toolsForOwner(worker, on).run("get_my_time_off", input),
  );
/** What `get_worker_leave` gives their Approver of `worker`. */
const theirs = (worker: Worker, input = {}, on = today) =>
  resultOf<Result>(
    team
      .toolsFor([worker], on)
      .run("get_worker_leave", { worker: worker.id, ...input }),
  );
/** What `request_leave`'s card says to `worker` of these days. */
async function cardOf(
  worker: Worker,
  firstDay: string,
  lastDay: string,
  { typeId = annual.id, on = today } = {},
) {
  const answered = await team
    .toolsForOwner(worker, on)
    .run("request_leave", { typeId, firstDay, lastDay }, { step: "propose" });
  if (answered.status !== 200 || !("proposal" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.proposal.summary;
}
/** `result`'s one Balance of the Type with `id`. */
const balanceOf = ({ balances }: Result, id = annual.id) =>
  balances.items.find(({ typeId }) => typeId === id);

/** A Worker employed as `employed` says in Time's Copy. */
async function employed(as: {
  startDate?: string;
  serviceDate?: string;
  leavingDate?: string;
}) {
  const worker = await team.aWorker();
  await team.owner
    .updateTable("workerCopies")
    .set(as)
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

const onlyNext =
  "The Allowance of a Type with `service` grows by Steps, and only the next one can be seen. Asked about one after it, or how much there will be further on than it, say you can only see the next: give no figure for later, and never say there are none.";

describe("request_leave's card, of a Type with Steps", () => {
  it("says what the Leave year has throughout, for the service reached, before a Step still to come", async () => {
    const worker = await team.aWorker();

    expect(await cardOf(worker, "2027-02-01", "2027-02-02")).toBe(
      "Annual leave, Mon 1 to Tue 2 Feb 2027, 2 days. Goes to an Approver to approve or decline. Leaves 25 days of Annual leave in the Leave year to 31 Dec 2027. That Leave year has 27 days throughout, for the 7 years’ service reached on 6 Jan 2027.",
    );
  });

  it("says nothing of a Step already reached", async () => {
    const worker = await team.aWorker();

    expect(await cardOf(worker, "2026-07-06", "2026-07-07")).not.toContain(
      "throughout",
    );
  });

  it("names each Leave year it falls in, only the next Step's saying so", async () => {
    const worker = await team.aWorker();

    const card = await cardOf(worker, "2027-12-30", "2028-01-04");

    expect(card).toContain(
      "Leaves 25 days of Annual leave in the Leave year to 31 Dec 2027. The Leave year to 31 Dec 2027 has 27 days throughout, for the 7 years’ service reached on 6 Jan 2027.",
    );
    // 2028's is a Step after the next.
    expect(card.match(/throughout/g)).toHaveLength(1);
    expect(card).not.toContain("8 years");
  });
});

describe.each([
  ["get_my_time_off", mine, "Your", "you"],
  ["get_worker_leave", theirs, "Their", "they"],
] as const)("%s, of a Type with Steps", (_tool, asked, whose, who) => {
  it("gives the Allowance, the service behind it and the next Step by the Leave year it counts for, with a note that only the next can be seen", async () => {
    const result = await asked(await team.aWorker());

    expect(balanceOf(result)).toMatchObject({
      entitlement: 26,
      service: {
        allowance: 26,
        why: `${whose} Allowance is 26 days because ${who} reached 6 years’ service on 6 Jan 2026, and it counts for the whole of this Leave year.`,
        next: { allowance: 27, from: "2027-01-01" },
      },
    });
    expect(result.note).toContain(onlyNext);
  });

  it("gives a Service date, and that service counts from it", async () => {
    const worker = await employed({
      startDate: "2025-09-01",
      serviceDate: "2020-03-01",
    });

    expect(balanceOf(await asked(worker))!.service).toEqual({
      allowance: 26,
      why: `${whose} Allowance is 26 days because ${who} reached 6 years’ service on 1 Mar 2026, and it counts for the whole of this Leave year. Service counts from 1 Mar 2020, before the Start date.`,
      serviceDate: "2020-03-01",
      next: { allowance: 27, from: "2027-01-01" },
    });
  });

  it("says why before the first Step, and that there's none to come after the last", async () => {
    const fresh = await employed({ startDate: "2026-01-05" });
    expect(balanceOf(await asked(fresh))!.service).toEqual({
      allowance: 25,
      why: `${whose} Allowance is 25 days because ${who} won’t have reached 6 years’ service by 31 Dec 2026.`,
      next: { allowance: 26, from: "2032-01-01" },
    });

    const longest = await employed({ startDate: "2010-01-04" });
    expect(balanceOf(await asked(longest))!.service).toMatchObject({
      allowance: 30,
      next: null,
    });
  });

  it("gives the Leave year the next Step counts for, but not the Step after it, nor says there's none", async () => {
    const result = await asked(await team.aWorker(), { year: 2027 });

    expect(balanceOf(result)).toMatchObject({ entitlement: 27 });
    expect(balanceOf(result)!.service).toEqual({
      allowance: 27,
      why: `${whose} Allowance is 27 days because ${who} reach 7 years’ service on 6 Jan 2027, and it counts for the whole of this Leave year.`,
    });
    expect(result.note).toContain(onlyNext);
  });

  it("gives no Balance of a Leave year resting on a Step after the next, saying so in the note", async () => {
    const result = await asked(await team.aWorker(), { year: 2030 });

    expect(result.balances).toEqual({ total: 0, items: [] });
    expect(result.note).toContain(
      "Annual leave has no Balance here: what it gives in this Leave year rests on a Step after the next, which can't be seen. Say you can only see the next Step, and never that nothing is left.",
    );
  });

  it("keeps the Balance of a Leave year still on the next Step, and of one after they leave", async () => {
    const at100 = await employed({ startDate: "2018-09-03" });
    // 8 years in 2026, 10 in 2028: 2027 has no Step of its own.
    expect(balanceOf(await asked(at100, { year: 2027 }))).toMatchObject({
      entitlement: 28.5,
      service: { next: { allowance: 30, from: "2028-01-01" } },
    });
    expect(balanceOf(await asked(at100, { year: 2028 }))).toMatchObject({
      entitlement: 30,
      service: { next: null },
    });

    const leaving = await employed({ leavingDate: "2026-09-30" });
    expect(balanceOf(await asked(leaving))!.service).toMatchObject({
      allowance: 26,
      next: null,
    });
    expect(balanceOf(await asked(leaving, { year: 2030 }))).toMatchObject({
      entitlement: 0,
      service: { next: null },
    });
  });

  it("counts the next Step from the Start date for someone yet to start", async () => {
    const joining = await employed({
      startDate: "2027-02-01",
      serviceDate: "2020-03-01",
    });

    expect(
      balanceOf(await asked(joining, { year: 2027 }))!.service,
    ).toMatchObject({
      allowance: 27,
      next: { allowance: 28.5, from: "2028-01-01" },
    });
  });
});

describe("no Tool ever gives a Step after the next", () => {
  // Amounts nothing else in a result could be. The next Step is 7 years' in
  // 2027, or, counting from the next Leave year, 6 years', reached in 2026.
  it.each([
    ["reachedIn", [126, 127, 128, 129, 130], 127],
    ["next", [226, 227, 228, 229, 230], 226],
  ] as const)(
    "counting from %s, whichever Leave year is asked for and whichever days",
    async (countFrom, gives, next) => {
      const worker = await team.aWorker();
      const type = await team.offered(`By Step, ${countFrom}`, "leave", {
        ...byStep({
          steps: {
            countFrom,
            list: gives.map((allowance, index) => ({
              months: 72 + 12 * index,
              allowance,
            })),
          },
        }),
      });
      const later = new RegExp(
        `\\b(${gives.filter((step) => step > next).join("|")})\\b|\\b(8|9|10) years`,
      );

      let seen = "";
      for (const year of [2025, 2026, 2027, 2028, 2029, 2030, 2036]) {
        for (const asked of [mine, theirs]) {
          const result = JSON.stringify(await asked(worker, { year }));
          expect(result, `${year}`).not.toMatch(later);
          seen += result;
        }
        const card = await cardOf(worker, `${year}-12-20`, `${year}-12-28`, {
          typeId: type.id,
          on: `${Math.min(year, 2026)}-06-15`,
        });
        // But for what's left, the form's own figure in any Leave year: the
        // model is told only that a card waits, never what it says.
        expect(card.replace(/Leaves [^.]*\./g, ""), `${year}`).not.toMatch(
          later,
        );
      }
      expect(seen).toContain(`"allowance":${next}`);
    },
  );
});

it("adds nothing for a Type without Steps", async () => {
  const worker = await team.aWorker();
  const plain = await team.offered("Volunteering", "leave", {
    ...byStep({ steps: undefined }),
  });

  const result = await theirs(worker);

  expect(balanceOf(result, plain.id)).not.toHaveProperty("service");
  expect(result.note).toContain(leaveOnly);
});
