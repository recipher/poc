import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { UserLister } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createApprovalsData } from "../data/approvals.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import type { ApprovalStep } from "../lib/approval-steps";
import { renderAt } from "../test/render";

const db = await testDb<DB>();
const data = createTimeData(db);
const publisher = memoryPublisher<TimeEvent>();
const priya = { id: "auth0|priya", name: "Priya", email: "priya@example.com" };
const hana = { id: "auth0|hana", name: "Hana", email: "hana@example.com" };
const policies = createPoliciesData(db, priya, publisher);
const approvals = createApprovalsData(db, priya, publisher);

const acme = seededAccount("Acme Construction");

async function addType(name: string, family: "leave" | "absence" = "leave") {
  const added = await policies.addType({ name, family });
  if (!added.ok) throw new Error("The Type was refused");
  return added.value;
}
const study = await addType("Study leave");
const appointment = await addType("Appointment", "absence");

const managers: ApprovalStep = { approvers: [{ kind: "workforce_manager" }] };
const hrs: ApprovalStep = { approvers: [{ kind: "hr_manager" }] };

/** Saves `steps` as `author`, from a page opened just now. */
async function saved(
  steps: ApprovalStep[] | null,
  author: typeof priya = priya,
) {
  const data = createApprovalsData(db, author, publisher);
  const { version } = (await data.findWorkflow(acme))!;
  const result = await data.saveWorkflow({ accountId: acme, steps, version });
  if (!result.ok) throw new Error(`Refused: ${result.failure}`);
}
const kept = async () => {
  const { own, steps } = (await approvals.findWorkflow(acme))!;
  return own ? steps : null;
};

const setArchived = (archived: boolean) =>
  db
    .updateTable("accountCopies")
    .set({ archived })
    .where("id", "=", acme)
    .execute();

const sees = ["can_view", "can_view_approval_workflow"];
const changer: Grants = {
  [`account:${acme}`]: [...sees, "can_change_approval_workflow"],
};

const people: Record<string, string[]> = {
  owner: ["priya"],
  workforce_manager: ["wendy"],
};
const userLister: UserLister = {
  usersOf: async (_, relation) => people[relation] ?? [],
};

async function open(grants: Grants = changer) {
  renderAt(`/approvals/${acme}`, data, {
    policies,
    approvals,
    grants,
    userLister,
  });
  await screen.findByRole("heading", { name: "Who approves requests" });
}

const steps = () =>
  within(screen.getByRole("list", { name: "Approval steps" })).getAllByRole(
    "listitem",
  );
const click = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const tick = (step: HTMLElement, name: string | RegExp) =>
  userEvent.click(within(step).getByRole("checkbox", { name }));
const save = () => click("Save");
const doneEditing = () =>
  waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument(),
  );

afterEach(async () => {
  await setArchived(false);
  await saved(null);
});

describe("setting up an Account’s own steps", () => {
  it("starts from a copy of the default, saved together once changed", async () => {
    await open();
    await click("Set up your own steps");

    const [first, ...others] = steps();
    expect(others).toEqual([]);
    for (const kind of [
      "Workforce managers",
      "HR managers",
      "The Account Owner",
      "The HR team",
    ]) {
      expect(
        within(first!).getByRole("checkbox", { name: kind }),
      ).toBeChecked();
    }
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(
      screen.getByText(
        "Requests already made keep the steps they started with.",
      ),
    ).toBeVisible();

    await tick(first!, "HR managers");
    await tick(first!, "The Account Owner");
    await tick(first!, "The HR team");
    await click("Add a step");
    const second = steps()[1]!;
    await tick(second, "HR managers");
    await tick(second, /at least/);
    const days = within(second).getByRole("spinbutton");
    await userEvent.clear(days);
    await userEvent.type(days, "10");
    await tick(second, "It’s one of these Types");
    await tick(second, study.name);
    await tick(second, appointment.name);
    expect(await kept()).toBeNull();
    await save();
    await doneEditing();

    expect(await kept()).toEqual([
      managers,
      {
        ...hrs,
        atLeastDays: 10,
        typeIds: expect.arrayContaining([study.id, appointment.id]),
      },
    ]);
    expect(steps()[1]).toHaveTextContent(
      /Only for (Study leave or Appointment|Appointment or Study leave), of at least 10 days/,
    );
    expect(screen.getByText(/has its own steps/)).toBeVisible();
  });

  it("moves and removes steps, up to five", async () => {
    await saved([managers, hrs, { ...hrs, atLeastDays: 5 }]);
    await open();
    await click("Change the steps");

    await click("Move step 2 up");
    await click("Remove step 3");
    while (steps().length < 5) await click("Add a step");
    expect(
      screen.queryByRole("button", { name: "Add a step" }),
    ).not.toBeInTheDocument();
    for (const n of [5, 4, 3]) await click(`Remove step ${n}`);
    await save();
    await doneEditing();

    expect(await kept()).toEqual([hrs, managers]);
  });

  it("leaves everything as it was on Cancel", async () => {
    await saved([managers, hrs]);
    await open();
    await click("Change the steps");
    await click("Remove step 2");
    await click("Cancel");

    expect(steps()).toHaveLength(2);
    expect(await kept()).toEqual([managers, hrs]);
  });

  it("warns of the steps as they’re edited, and saves despite it", async () => {
    await open();
    await click("Set up your own steps");
    const [first] = steps();
    await tick(first!, "The HR team");
    await tick(first!, "Workforce managers");
    await tick(first!, "The Account Owner");

    expect(first).toHaveTextContent(/has no HR managers, so only/);
    await save();
    await doneEditing();
    expect(await kept()).toEqual([hrs]);
  });
});

describe("steps that can’t be saved", () => {
  it("say what each needs", async () => {
    await saved([managers]);
    await open();
    await click("Change the steps");
    await click("Add a step");
    const second = steps()[1]!;
    await tick(second, /at least/);
    await userEvent.clear(within(second).getByRole("spinbutton"));
    await tick(second, "It’s one of these Types");
    await save();

    expect(second).toHaveTextContent("Choose at least one kind of approver.");
    expect(second).toHaveTextContent("Say how many days, from 1 to 366.");
    expect(second).toHaveTextContent("Choose at least one Type.");
    expect(await kept()).toEqual([managers]);
  });

  it("are those that each have a condition", async () => {
    await saved([managers]);
    await open();
    await click("Change the steps");
    await tick(steps()[0]!, /at least/);
    await save();

    expect(
      screen.getByText(/^At least one step must have no conditions/),
    ).toBeVisible();
    expect(await kept()).toEqual([managers]);
  });

  it("are those someone else changed meanwhile, whatever the page has read since", async () => {
    await saved([managers]);
    await open();
    await click("Change the steps");
    await saved([managers, hrs], hana);
    // As looking away and back does.
    document.dispatchEvent(new Event("visibilitychange"));
    await within(
      screen.getByRole("complementary", { name: "History" }),
    ).findByText(/^Hana changed the steps/);
    await tick(steps()[0]!, "HR managers");
    await save();

    expect(
      await screen.findByText(
        /changed these steps since you opened them. Reload/,
      ),
    ).toBeVisible();
    expect(await kept()).toEqual([managers, hrs]);
  });

  it("are any by someone who has lost the role since", async () => {
    const grants = { ...changer };
    await open(grants);
    await click("Set up your own steps");
    await tick(steps()[0]!, "The HR team");
    grants[`account:${acme}`] = sees;
    await save();

    expect(
      await screen.findByRole("heading", { name: /permitted/i }),
    ).toBeVisible();
    expect(await kept()).toBeNull();
  });

  it("are any once the Account is Archived", async () => {
    await open();
    await click("Set up your own steps");
    await tick(steps()[0]!, "The HR team");
    await setArchived(true);
    await save();

    expect(await screen.findByText(/is Archived, so/)).toBeVisible();
    expect(await kept()).toBeNull();
  });
});

describe("going back to the default", () => {
  it("is offered while the Account has its own", async () => {
    await saved([managers, hrs]);
    await open();
    await click("Go back to the default");

    expect(await screen.findByText(/follows the default/)).toBeVisible();
    expect(await kept()).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Go back to the default" }),
    ).not.toBeInTheDocument();
  });

  it("is refused if someone else changed the steps meanwhile", async () => {
    await saved([managers]);
    await open();
    await saved([managers, hrs], hana);
    await click("Go back to the default");

    expect(
      await screen.findByText(/changed these steps since you opened them/),
    ).toBeVisible();
    expect(await kept()).toEqual([managers, hrs]);
  });
});

describe("who may change them", () => {
  it("isn’t someone who may only see them, as a Workforce manager", async () => {
    await saved([managers]);
    await open({ [`account:${acme}`]: sees });

    expect(
      screen.getByText(
        "The Account Owner, HR managers and Administrators can change these.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /steps|default/ }),
    ).not.toBeInTheDocument();
  });

  it("is an Administrator", async () => {
    await open(administratorGrants());

    expect(
      screen.getByRole("button", { name: "Set up your own steps" }),
    ).toBeVisible();
  });

  it("is nobody while the Account is Archived", async () => {
    await saved([managers]);
    await setArchived(true);
    await open();

    expect(
      screen.queryByRole("button", { name: /steps|default/ }),
    ).not.toBeInTheDocument();
  });
});

it("shows the History beside them, to someone who may only see them", async () => {
  await saved([managers, { ...hrs, typeIds: [study.id] }]);
  await saved([managers], hana);
  await saved(null);
  await open({ [`account:${acme}`]: sees });

  const lines = within(
    screen.getByRole("complementary", { name: "History" }),
  ).getAllByRole("listitem");
  expect(lines[0]).toHaveTextContent(/^Priya went back to the default, \d/);
  expect(lines[1]).toHaveTextContent(
    /^Hana changed the steps, \d+ \w+ \d+: a Workforce manager$/,
  );
  expect(lines[2]).toHaveTextContent(
    /^Priya set up its own steps, \d+ \w+ \d+: a Workforce manager, then an HR manager \(only for Study leave\)$/,
  );
});
