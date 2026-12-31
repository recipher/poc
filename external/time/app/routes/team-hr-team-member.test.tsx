import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { doesNotCount, noCarryOver } from "../lib/policies";
import { contextOf, renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";
import { action as timeOffAction } from "./team-worker-time-off";
import { action as timesheetAction } from "./team-worker-timesheet";
import { action as workingPatternAction } from "./team-worker-working-pattern";
import { loader as exportLoader } from "./timesheet-export";

// Team for an HR team member, who covers Workers by Country (ADR 0123): of
// several Accounts and of none, with nothing held on any Account.

const db = await testDb<DB>();
const data = createTimeData(db);
const helen = {
  id: "auth0|helen",
  name: "Helen Ward",
  email: "helenward@recipher.co.uk",
};
const policies = createPoliciesData(db, helen, memoryPublisher());
const timeOff = createTimeOffData(db, helen, memoryPublisher());
const timesheet = createTimesheetData(db, helen, memoryPublisher());
const workingPatterns = createWorkingPatternsData(db, helen, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const oliver = worker("Oliver Bennett");
const callum = worker("Callum Reid");
/** Unallocated. */
const hannah = worker("Hannah Price");
/** On Acme with Oliver, in a Country helen's team doesn't cover. */
const sanne = worker("Sanne Visser");
const acme = seededAccount("Acme Construction");

const today = "2026-06-15";

const covering = [
  "can_view",
  "can_manage_time",
  "can_decide_time",
  "can_approve_as_hr_team",
];
const covers = (...workers: { id: string }[]): Grants =>
  Object.fromEntries(workers.map(({ id }) => [`worker:${id}`, covering]));
const asHelen = {
  email: helen.email,
  grants: covers(oliver, callum, hannah),
  policies,
  timeOff,
  timesheet,
  workingPatterns,
  today,
};
/** Hannah, on the HR team that covers her. */
const asHannah = {
  ...asHelen,
  email: hannah.email,
  grants: {
    ...covers(oliver, callum),
    [`worker:${hannah.id}`]: ["can_view", "can_manage_time", "owner"],
  },
};

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  const offered = async (
    name: string,
    family: "leave" | "absence",
    settings: Parameters<typeof policies.setPolicyType>[2],
  ) => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings, setUpDay);
    return added.value;
  };
  annual = await offered("Annual leave", "leave", {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  });
  sickness = await offered("Sickness", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  });
  const set = await policies.setTimesheet(defaultId, { state: "optional" });
  if (!set.ok) throw new Error("The Timesheet was refused");
});

/** Posts `fields` to `action`, a tab's of the Worker with `workerId`. */
const post = (
  action: (args: never) => Promise<unknown>,
  workerId: string,
  fields: Record<string, string> | [string, string][],
  as: Parameters<typeof contextOf>[1] = asHelen,
) =>
  action({
    request: new Request(`http://time.test/team/${workerId}`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { workerId },
    context: contextOf(data, as),
  } as never);

/** A request of `workerId`'s for Annual leave on `day`. */
async function requested(workerId: string, day: string) {
  const added = await timeOff.addTimeOff(
    {
      workerId,
      typeId: annual.id,
      firstDay: day,
      lastDay: day,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

const stateOf = async (workerId: string, id: string) =>
  (await timeOff.ownTimeOff(workerId, id, today))?.timeOff.state;

const list = async () =>
  within(await screen.findByRole("region", { name: "Team" }));
/** Each Account's heading, and its Workers' names. */
const groups = async () =>
  (await (await list()).findAllByRole("list")).map((group) => [
    group.getAttribute("aria-label"),
    within(group)
      .getAllByRole("link")
      .map((row) => row.querySelector(".font-medium")!.textContent),
  ]);

describe("Team for an HR team member", () => {
  it("lists the Workers they cover, Unallocated included, and no other of their Accounts'", async () => {
    renderAt("/team", data, asHelen);

    expect(await groups()).toEqual([
      ["Acme Construction", ["Oliver Bennett"]],
      ["Brightside Homes", ["Callum Reid"]],
      ["Unallocated", ["Hannah Price"]],
    ]);
  });

  it("filters to an Account they hold nothing on, to the Workers they cover there", async () => {
    renderAt("/team", data, asHelen);
    expect(
      await (
        await list()
      ).findByRole("link", { name: "Only Acme Construction" }),
    ).toHaveAttribute("href", `/team?account=${acme}`);

    cleanup();
    renderAt(`/team?account=${acme}`, data, asHelen);
    const filter = within(
      await screen.findByRole("group", { name: "Account" }),
    );
    expect(filter.getByText("Acme Construction")).toBeVisible();
    expect(await groups()).toEqual([["Acme Construction", ["Oliver Bennett"]]]);
  });

  it("filters to the Unallocated Workers they cover", async () => {
    renderAt("/team?account=unallocated", data, asHelen);

    expect(await groups()).toEqual([["Unallocated", ["Hannah Price"]]]);
  });

  it("doesn't offer Unallocated when they cover no such Worker", async () => {
    renderAt("/team", data, { ...asHelen, grants: covers(oliver, callum) });

    await (await list()).findByRole("link", { name: "Only Brightside Homes" });
    expect(
      screen.queryByRole("link", { name: "Only Unallocated" }),
    ).not.toBeInTheDocument();
  });

  it("exports the Timesheets of an Account's Workers they cover alone", async () => {
    for (const { id } of [oliver, sanne]) {
      const saved = await timesheet.saveDay(
        {
          workerId: id,
          date: "2026-06-01",
          stretches: [{ start: "09:00", end: "17:00" }],
          notWorked: false,
          version: 0,
        },
        new Date("2026-06-15T10:00:00Z"),
      );
      if (!saved.ok) throw new Error(saved.failure);
    }

    const response = (await exportLoader({
      request: new Request(
        `http://time.test/timesheet-export?account=${acme}&from=2026-06-01&to=2026-06-01`,
      ),
      params: {},
      context: contextOf(data, asHelen),
    } as unknown as Parameters<typeof exportLoader>[0])) as Response;

    const csv = await response.text();
    expect(csv).toContain("Oliver Bennett");
    expect(csv).not.toContain("Sanne Visser");
  });

  it("approves an Unallocated Worker's Leave", async () => {
    const { id } = await requested(hannah.id, "2026-07-06");

    renderAt(`/team/${hannah.id}`, data, asHelen);
    const cards = within(
      await screen.findByRole("region", { name: "To decide" }),
    );
    fireEvent.click(cards.getByRole("button", { name: "Approve" }));

    await waitFor(async () =>
      expect(await stateOf(hannah.id, id)).toBe("approved"),
    );
  });

  it("records Leave and Absence", async () => {
    for (const [type, day] of [
      [annual, "2026-07-13"],
      [sickness, "2026-06-03"],
    ] as const) {
      expect(
        await post(timeOffAction, callum.id, {
          intent: "add-time-off",
          typeId: type.id,
          firstDay: day,
          lastDay: day,
        }),
      ).toEqual({ intent: "add-time-off", ok: true });
    }
  });

  it("corrects a Timesheet and sets a Working pattern", async () => {
    await post(timesheetAction, callum.id, {
      date: "2026-06-05",
      version: "0",
      start: "09:00",
      end: "17:00",
    });
    expect(
      await timesheet.days(callum.id, "2026-06-05", "2026-06-05"),
    ).toMatchObject([{ stretches: [{ start: "09:00", end: "17:00" }] }]);

    expect(
      await post(workingPatternAction, callum.id, [
        ["intent", "add"],
        ["from", "2026-09-07"],
        ["weeks", "1"],
        ...[450, 450, 450, 450, 0, 0, 0].map((length): [string, string] => [
          "minutes",
          String(length),
        ]),
      ]),
    ).toEqual({ ok: true });
  });

  it("never decides their own Leave, though their team covers them", async () => {
    const { id } = await requested(hannah.id, "2026-08-03");

    await expect(
      post(
        timeOffAction,
        hannah.id,
        { intent: "decide-time-off", id, decision: "approve" },
        asHannah,
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await stateOf(hannah.id, id)).toBe("requested");
  });

  it("records nothing for a Worker they don't cover", async () => {
    await expect(
      post(timeOffAction, sanne.id, {
        intent: "add-time-off",
        typeId: sickness.id,
        firstDay: "2026-06-03",
        lastDay: "2026-06-03",
      }),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });
});
