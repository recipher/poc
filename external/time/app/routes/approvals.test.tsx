import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createApprovalsData } from "../data/approvals.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import type { ApprovalStep } from "../lib/approval-steps";
import { setApprovalWorkflow } from "../test/approval-workflow";
import { filterSwitch } from "../test/list";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const approvalsData = createApprovalsData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const data = createTimeData(db);
const policies = createPoliciesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const acme = seededAccount("Acme Construction");
const brightside = seededAccount("Brightside Homes");

async function addType(name: string) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error("The Type was refused");
  return added.value;
}
const one = await addType("Study leave");
const two = await addType("Volunteering");

const sees = (...accounts: string[]): Grants =>
  Object.fromEntries(
    accounts.map((id) => [
      `account:${id}`,
      ["can_view", "can_view_approval_workflow"],
    ]),
  );

/** FGA's ListUsers, answering `held` of Acme Construction, and what it was asked. */
function holding(held: Record<string, string[]>) {
  const asked: string[] = [];
  const userLister: UserLister = {
    async usersOf(object, relation) {
      asked.push(`${object}#${relation}`);
      return object === `account:${acme}` ? (held[relation] ?? []) : [];
    },
  };
  return { userLister, asked };
}

const everyRole = {
  owner: ["priya"],
  workforce_manager: ["wendy"],
  hr_manager: ["hana"],
};

const step = (
  kinds: string[],
  conditions: Omit<ApprovalStep, "approvers"> = {},
): ApprovalStep => ({
  approvers: kinds.map((kind) => ({ kind })),
  ...conditions,
});

function open(
  url: string,
  {
    grants = sees(acme),
    userLister = holding(everyRole).userLister,
  }: { grants?: Grants; userLister?: UserLister } = {},
) {
  return renderAt(url, data, {
    policies,
    approvals: approvalsData,
    grants,
    userLister,
  });
}

/** Opens Acme Construction's page with `steps` its own, and gives its cards. */
async function cardsOf(
  steps: ApprovalStep[] | null,
  held: Record<string, string[]> = everyRole,
) {
  await setApprovalWorkflow(db, acme, steps);
  open(`/approvals/${acme}`, { userLister: holding(held).userLister });
  return within(
    await screen.findByRole("list", { name: "Approval steps" }),
  ).getAllByRole("listitem");
}

const setArchived = (id: string, archived: boolean) =>
  db
    .updateTable("accountCopies")
    .set({ archived })
    .where("id", "=", id)
    .execute();

const nobody =
  "Nobody can decide this Approval step now. Requests will wait here for an Administrator.";
const tooFew = /too few people here/;

afterEach(async () => {
  await setApprovalWorkflow(db, acme, null);
  await setArchived(acme, false);
});

describe("who sees Approvals", () => {
  it.each(["/approvals", `/approvals/${acme}`])(
    "%s is Not permitted for someone who may see no Account’s",
    async (url) => {
      open(url, { grants: { [`account:${acme}`]: ["can_view"] } });

      expect(
        await screen.findByRole("heading", { name: /permitted/i }),
      ).toBeVisible();
    },
  );

  it("doesn’t find an Account whose workflow isn’t theirs to see", async () => {
    const { userLister, asked } = holding(everyRole);
    open(`/approvals/${brightside}`, { userLister });

    expect(
      await screen.findByRole("heading", { name: "Account not found" }),
    ).toBeVisible();
    expect(asked).toEqual([]);
  });

  it("doesn’t find an Account there isn’t", async () => {
    open("/approvals/nowhere", { grants: administratorGrants() });

    expect(
      await screen.findByRole("heading", { name: "Account not found" }),
    ).toBeVisible();
  });

  it("is where / lands someone who has no other Section", async () => {
    open("/");

    await waitFor(() => expect(location()).toBe(`/approvals/${acme}`));
  });
});

describe("choosing an Account", () => {
  it("goes straight to the one Account someone has, with no list", async () => {
    open("/approvals");

    await waitFor(() => expect(location()).toBe(`/approvals/${acme}`));
    expect(
      await screen.findByRole("heading", { name: "Who approves requests" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("navigation", { name: "Accounts" }),
    ).not.toBeInTheDocument();
  });

  /** The list's rows, once it shows, line by line. */
  const rows = async () =>
    within(await screen.findByRole("region", { name: "Accounts" }))
      .getAllByRole("link", { name: /Default|step|default/ })
      .map((row) =>
        [...row.querySelectorAll("span")]
          .filter((span) => !span.querySelector("span"))
          .map(({ textContent }) => textContent),
      );

  it("lists several, each on the default or its own, asking nobody’s roles", async () => {
    const { userLister, asked } = holding(everyRole);
    await setApprovalWorkflow(db, acme, [
      step(["workforce_manager"]),
      step(["hr_manager"]),
    ]);
    open("/approvals", { grants: sees(acme, brightside), userLister });

    expect(await rows()).toEqual([
      ["Acme Construction", "Its own, 2 Approval steps"],
      ["Brightside Homes", "Default"],
    ]);
    expect(screen.getByText("Choose an Account")).toBeVisible();
    expect(asked).toEqual([]);
  });

  it("lists the Archived only once asked for", async () => {
    await setArchived(acme, true);
    open("/approvals", { grants: administratorGrants() });

    expect((await rows()).map(([name]) => name)).not.toContain(
      "Acme Construction",
    );
    fireEvent.click(await filterSwitch("Show Archived"));

    await waitFor(() => expect(location()).toBe("/approvals?archived"));
    await waitFor(async () =>
      expect(await rows()).toEqual([
        [
          "Acme Construction",
          "Follows the default while it’s Archived",
          "Archived",
        ],
      ]),
    );
  });

  it("searches in the address, which an Account’s page keeps", async () => {
    open("/approvals", { grants: sees(acme, brightside) });
    await rows();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "bright" },
    });
    fireEvent.submit(screen.getByRole("search"));

    await waitFor(() => expect(location()).toBe("/approvals?q=bright"));
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    fireEvent.click(screen.getByRole("link", { name: /^Brightside Homes/ }));
    await waitFor(() =>
      expect(location()).toBe(`/approvals/${brightside}?q=bright`),
    );
    expect(
      await screen.findByRole("link", { name: "Back to Accounts" }),
    ).toHaveAttribute("href", "/approvals?q=bright");
  });

  it("says when no Account matches, and clears the search", async () => {
    open("/approvals?q=zzz", { grants: sees(acme, brightside) });

    expect(await screen.findByText("No Accounts match")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => expect(location()).toBe("/approvals"));
  });
});

describe("an Account’s steps", () => {
  it("shows the default’s one step, for every request", async () => {
    const [card, ...others] = await cardsOf(null);

    expect(others).toEqual([]);
    expect(card).toHaveTextContent(
      "A Workforce manager, an HR manager, the Account Owner or the HR team",
    );
    expect(card).toHaveTextContent("Every request");
    expect(
      screen.getByText(/Acme Construction follows the default/),
    ).toBeVisible();
  });

  it("shows its own in order, each with its conditions", async () => {
    const cards = await cardsOf([
      step(["workforce_manager"]),
      step(["hr_manager"], { typeIds: [one.id, two.id] }),
      step(["account_owner"], { atLeastDays: 10 }),
      step(["account_owner"], { typeIds: [one.id], atLeastDays: 1 }),
    ]);

    expect(
      cards.map((card) => within(card).getByRole("heading").textContent),
    ).toEqual([
      "Approval step 1",
      "Approval step 2",
      "Approval step 3",
      "Approval step 4",
    ]);
    expect(cards[0]).toHaveTextContent("A Workforce managerEvery request");
    expect(cards[1]).toHaveTextContent("Only for Study leave or Volunteering");
    expect(cards[2]).toHaveTextContent("Only for requests of at least 10 days");
    expect(cards[3]).toHaveTextContent(
      "Only for Study leave, of at least 1 day",
    );
    expect(
      screen.getByText(/Acme Construction has its own Approval steps/),
    ).toBeVisible();
  });

  it("shows an Archived Account’s Workers on the default, its own kept", async () => {
    await setArchived(acme, true);
    const { userLister, asked } = holding({});
    await setApprovalWorkflow(db, acme, [step(["hr_manager"])]);
    open(`/approvals/${acme}`, { userLister });

    expect(
      await screen.findByText(
        /Acme Construction is Archived, so its Workers follow the default/,
      ),
    ).toHaveTextContent("Its own Approval steps apply again if it’s restored.");
    expect(screen.getByText(/the Account Owner or the HR team/)).toBeVisible();
    expect(asked).toEqual([]);
  });
});

describe("the warnings", () => {
  it("asks FGA who holds each role on the one Account", async () => {
    const { userLister, asked } = holding(everyRole);
    open(`/approvals/${acme}`, {
      grants: sees(acme, brightside),
      userLister,
    });

    await screen.findByRole("heading", { name: "Who approves requests" });
    expect(asked.sort()).toEqual([
      `account:${acme}#hr_manager`,
      `account:${acme}#owner`,
      `account:${acme}#workforce_manager`,
    ]);
  });

  it("are none when each step has someone of its own", async () => {
    const cards = await cardsOf([
      step(["workforce_manager"]),
      step(["hr_manager"]),
    ]);

    for (const card of cards) {
      expect(card).not.toHaveTextContent(/can decide/);
    }
    expect(screen.queryByText(tooFew)).not.toBeInTheDocument();
  });

  it("say on its card that nobody can decide a step", async () => {
    const [held, empty] = await cardsOf(
      [step(["workforce_manager"]), step(["hr_manager"])],
      { workforce_manager: ["wendy"] },
    );

    expect(held).not.toHaveTextContent(nobody);
    expect(empty).toHaveTextContent(nobody);
  });

  it("say a role nobody holds leaves the Account Owner alone", async () => {
    const [alone, owners] = await cardsOf(
      [step(["workforce_manager", "hr_manager"]), step(["account_owner"])],
      { owner: ["priya"] },
    );

    expect(alone).toHaveTextContent(
      "Acme Construction has no Workforce managers or HR managers, so only the Account Owner can decide it.",
    );
    expect(owners).not.toHaveTextContent(/so only/);
  });

  it("say a step naming the HR team depends on the Worker’s Country", async () => {
    const [alone, among, empty] = await cardsOf(
      [
        step(["hr_team"]),
        step(["workforce_manager", "hr_team"]),
        step(["hr_manager", "hr_team"]),
      ],
      { workforce_manager: ["wendy"] },
    );

    const anyone =
      "Whether anyone can decide it depends on the Worker’s Country.";
    expect(alone).toHaveTextContent(anyone);
    expect(among).toHaveTextContent(
      "Whether the HR team can decide it depends on the Worker’s Country.",
    );
    expect(empty).toHaveTextContent(anyone);
    expect(empty).not.toHaveTextContent(nobody);
  });

  it("say above the steps that too few different people hold their roles", async () => {
    await cardsOf([step(["workforce_manager"]), step(["hr_manager"])], {
      workforce_manager: ["wendy"],
      hr_manager: ["wendy"],
    });

    expect(screen.getByText(tooFew)).toBeVisible();
  });

  it("don’t count together steps that no one request needs", async () => {
    await cardsOf(
      [
        step(["workforce_manager"]),
        step(["account_owner"], { typeIds: [one.id] }),
        step(["account_owner"], { typeIds: [two.id] }),
      ],
      { owner: ["priya"], workforce_manager: ["wendy"] },
    );

    expect(screen.queryByText(tooFew)).not.toBeInTheDocument();
  });

  it("aren’t left out when FGA doesn’t say who holds the roles", async () => {
    // React logs an error that a page passes on.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    open(`/approvals/${acme}`, {
      userLister: {
        usersOf: () => Promise.reject(new FgaUnavailable("down")),
      },
    });

    expect(await screen.findByRole("heading", { level: 1 })).toBeVisible();
    expect(screen.queryByText("Who approves requests")).not.toBeInTheDocument();
    expect(logged).toHaveBeenCalled();
  });
});
