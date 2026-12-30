/** What My time off says of who approves a request (ADR 0126). */
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { pickDate } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, expect, it } from "vitest";

import { decideAsShown } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import type { ApprovalStep, ApproverRoles } from "../lib/approval-steps";
import { noCarryOver } from "../lib/policies";
import { setApprovalWorkflow } from "../test/approval-workflow";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
});
const as = (name: string) =>
  createTimeOffData(db, person(name), memoryPublisher());
const policies = createPoliciesData(db, person("Alice"), memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
const today = "2026-06-15";
const manager: ApproverRoles = {
  own: false,
  kinds: ["workforce_manager"],
  overrides: false,
};

const typeIds: Record<string, string> = {};
beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, approval] of [
    ["Annual leave", true],
    ["Study leave", true],
    ["Volunteering", false],
  ] as const) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    typeIds[name] = added.value.id;
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
      setUpDay,
    );
  }
  const steps: ApprovalStep[] = [
    { approvers: [{ kind: "workforce_manager" }] },
    { approvers: [{ kind: "hr_team" }], typeIds: [typeIds["Study leave"]!] },
    { approvers: [{ kind: "hr_manager" }], atLeastDays: 4 },
  ];
  await setApprovalWorkflow(owner, sanne.accountId!, steps);
});

const open = (
  address: string,
  who: { email: string; grants: Grants } = {
    email: sanne.email,
    grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] },
  },
) =>
  renderAt(address, data, {
    ...who,
    policies,
    timeOff: as("Sanne"),
    today,
  });

async function asked(firstDay: string, lastDay: string) {
  const added = await as("Sanne").addTimeOff(
    {
      workerId: sanne.id,
      typeId: typeIds["Annual leave"]!,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!added.ok) throw new Error(JSON.stringify(added));
  return added.value.id;
}
async function approvedByPriya(id: string) {
  const decided = await decideAsShown(
    as("Priya"),
    { id, workerId: sanne.id, decision: "approved", roles: manager },
    today,
  );
  if (!decided.ok) throw new Error(JSON.stringify(decided));
}

/** What a list of steps says of each, in order. */
const steps = (within_: ReturnType<typeof within>, name = "Who approves it") =>
  within(within_.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

const opened = async () =>
  within(await screen.findByRole("region", { name: "Opened time off" }));

/** The opened request's dates, being changed to end on `last`. */
async function changingTo(last: string, button = "Change dates") {
  fireEvent.click((await opened()).getByRole("button", { name: button }));
  const form = within(
    await screen.findByRole("form", { name: "Change dates" }),
  );
  await pickDate(form.getByLabelText("Last day"), last);
  return form;
}

it("lists the steps a request will need before it's sent, by its Type and days", async () => {
  open("/my-time-off/2026");
  fireEvent.click(
    await screen.findByRole("button", { name: "Request time off" }),
  );
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  const list = () => form.queryByRole("list", { name: "Who approves it" });
  expect(list()).not.toBeInTheDocument();

  await pickDate(form.getByLabelText("First day"), "2026-09-07");
  await pickDate(form.getByLabelText("Last day"), "2026-09-09");
  expect(steps(form)).toEqual(["1A Workforce manager"]);

  await pickDate(form.getByLabelText("Last day"), "2026-09-10");
  expect(steps(form)).toEqual(["1A Workforce manager", "2An HR manager"]);

  await chooseOption(form, "Type", /^Study/);
  expect(steps(form)).toEqual([
    "1A Workforce manager",
    "2The HR team",
    "3An HR manager",
  ]);

  await chooseOption(form, "Type", /^Volunt/);
  expect(list()).not.toBeInTheDocument();
});

it("judges a request's length by Holidays past the years the page loaded, new or changed", async () => {
  // Wednesday 10 January 2029, so four weekdays count three days.
  await owner
    .insertInto("holidayCountryYears")
    .values({
      country: sanne.country,
      year: 2029,
      version: 1,
      holidays: JSON.stringify([
        { name: "Far feast", date: "2029-01-10", regions: [] },
      ]),
    })
    .onConflict((oc) =>
      oc.columns(["country", "year"]).doUpdateSet((eb) => ({
        holidays: eb.ref("excluded.holidays"),
      })),
    )
    .execute();
  open("/my-time-off/2026");
  fireEvent.click(
    await screen.findByRole("button", { name: "Request time off" }),
  );
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  await pickDate(form.getByLabelText("First day"), "2029-01-08");
  await pickDate(form.getByLabelText("Last day"), "2029-01-11");
  await waitFor(() => expect(steps(form)).toEqual(["1A Workforce manager"]));
  expect(form.getByText("3 days")).toBeVisible();
  cleanup();

  const id = await asked("2026-08-10", "2026-08-10");
  open(`/my-time-off/2026?timeoff=${id}`);
  const changing = await changingTo("2029-01-11");
  await pickDate(changing.getByLabelText("First day"), "2029-01-08");
  expect(
    await changing.findByText("3 days", { selector: "strong" }),
  ).toBeVisible();
});

it("says who an open request waits for, and opens it with its steps above its History", async () => {
  const id = await asked("2026-09-14", "2026-09-18");
  await approvedByPriya(id);
  open("/my-time-off/2026");

  const requests = within(
    await screen.findByRole("region", { name: "Requested" }),
  );
  const link = requests.getByRole("link", { name: /14 Sep 2026/ });
  expect(link).toHaveTextContent(
    "Annual leave, 14 Sep 2026 – 18 Sep 2026 · 5 daysWaiting for an HR manager",
  );
  fireEvent.click(link);

  const shown = await opened();
  expect(steps(shown)).toEqual([
    expect.stringMatching(/^A Workforce managerApproved by Priya, /),
    "2An HR managerWaiting",
  ]);
  const list = shown.getByRole("list", { name: "Who approves it" });
  expect(
    list.compareDocumentPosition(
      shown.getByRole("region", { name: "History" }),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("lists none once nothing is Requested", async () => {
  const id = await asked("2026-10-05", "2026-10-06");
  await approvedByPriya(id);
  open(`/my-time-off/2026?timeoff=${id}`);
  const shown = await opened();
  expect(steps(shown)).toEqual([expect.stringMatching(/Approved by Priya/)]);
});

it("warns that adding days starts its approvals again, and whose stops counting", async () => {
  const id = await asked("2026-11-09", "2026-11-13");
  await approvedByPriya(id);
  open(`/my-time-off/2026?timeoff=${id}`);

  const form = await changingTo("2026-11-16");
  expect(
    await form.findByText(
      "Adding or moving days starts its approvals again. Priya’s approval will no longer count.",
    ),
  ).toBeVisible();
  expect(steps(form, "Who approves it then")).toEqual([
    "1A Workforce manager",
    "2An HR manager",
  ]);
  // Only said: nothing is saved until it is.
  expect(
    (await as("Sanne").ownTimeOff(sanne.id, id, today))?.timeOff.lastDay,
  ).toBe("2026-11-13");

  fireEvent.click(form.getByRole("button", { name: "Save" }));
  await waitFor(async () =>
    expect(steps(await opened())).toEqual([
      "1A Workforce managerWaiting",
      "2An HR managerNext",
    ]),
  );
});

it("warns an Approver correcting it in Team the same", async () => {
  const id = await asked("2026-12-07", "2026-12-08");
  open(`/team/${sanne.id}/2026?timeoff=${id}`, {
    email: "alice@example.com",
    grants: administratorGrants(),
  });
  const form = await changingTo("2026-12-10", "Correct dates");
  // Nobody has approved it yet, so nobody's stops counting.
  expect(
    await form.findByText("Adding or moving days starts its approvals again."),
  ).toBeVisible();
  expect(steps(form, "Who approves it then")).toHaveLength(2);
});

it.each([
  {
    who: "its Worker",
    at: `/my-time-off/2026`,
    button: "Change dates",
    days: ["2026-10-12", "2026-10-16", "2026-10-19"] as const,
  },
  {
    who: "an Approver in Team",
    at: `/team/${sanne.id}/2026`,
    button: "Correct dates",
    days: ["2026-10-26", "2026-10-30", "2026-11-02"] as const,
  },
])(
  "refuses to wipe an approval $who wasn't shown, and shows it, then saves",
  async ({ at, button, days: [first, last, later] }) => {
    const id = await asked(first, last);
    const inTeam = button === "Correct dates";
    open(
      `${at}?timeoff=${id}`,
      inTeam
        ? { email: "alice@example.com", grants: administratorGrants() }
        : undefined,
    );
    const form = await changingTo(later, button);
    await form.findByText("Adding or moving days starts its approvals again.");
    await approvedByPriya(id);
    const lastDay = async () =>
      (await as("Sanne").ownTimeOff(sanne.id, id, today))?.timeOff.lastDay;

    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(await form.findByRole("alert")).toHaveTextContent(
      "The request changed while you were editing it. Check what saving does now, then save again",
    );
    expect(
      await form.findByText(/Priya’s approval will no longer count\./),
    ).toBeVisible();
    expect(await lastDay()).toBe(last);

    await waitFor(() =>
      expect(form.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(async () => expect(await lastDay()).toBe(later));
  },
);

it("says that a cut leaving no step makes it Approved", async () => {
  const id = await asked("2026-11-23", "2026-11-27");
  await approvedByPriya(id);
  open(`/my-time-off/2026?timeoff=${id}`);

  const form = await changingTo("2026-11-25");
  expect(
    await form.findByText(
      /At 3 days it needs no more approval, so saving it makes it Approved\./,
    ),
  ).toBeVisible();
  expect(form.queryByText(/It stays Requested/)).not.toBeInTheDocument();
  fireEvent.click(form.getByRole("button", { name: "Save" }));
  await waitFor(async () =>
    expect(
      (await as("Sanne").ownTimeOff(sanne.id, id, today))?.timeOff.state,
    ).toBe("approved"),
  );
});
