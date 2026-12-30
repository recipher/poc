import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createApprovalsData } from "../data/approvals.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { location, renderAt as renderWith } from "../test/render";
import { worker as seededWorker } from "../test/worker.ts";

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

const timeOff = createTimeOffData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const entitlements = createEntitlementsData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const renderAt = (...[url, data, options]: Parameters<typeof renderWith>) =>
  renderWith(url, data, {
    policies,
    approvals: approvalsData,
    timeOff,
    entitlements,
    ...options,
  });

const acme = seededAccount("Acme Construction");
const brightside = seededAccount("Brightside Homes");
const sanne = seededWorker("Sanne Visser");
const idsOf = (accountId: string) =>
  seededWorkers.filter((w) => w.accountId === accountId).map(({ id }) => id);

/** A Worker FGA knows of, whom Time's Copy doesn't hold yet. */
const lagging = "01KZ0000000000000000000LG1";

const on = (ids: readonly string[], relations: readonly string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`worker:${id}`, relations]));

/** What an Account Owner or Workforce manager holds on their Account's Workers. */
const approver = [
  "can_view",
  "account_approver",
  "can_manage_time",
  "can_decide_time",
];

/** How an Account's requests are approved, which its Payroll manager doesn't see. */
const seesWorkflow = (accountId: string): Grants => ({
  [`account:${accountId}`]: ["can_view", "can_view_approval_workflow"],
});

/** sanne, a Worker: the Owner of her own Worker alone. */
const worker = {
  email: sanne.email,
  grants: on([sanne.id], ["can_view", "owner"]),
};
/** tom, the Owner of Brightside Homes, who is no Worker. */
const tom = {
  email: "tom@example.com",
  grants: { ...on(idsOf(brightside), approver), ...seesWorkflow(brightside) },
};
/** sanne as a Workforce manager of her own Account, Acme Construction. */
const approvingWorker = {
  email: sanne.email,
  grants: {
    ...seesWorkflow(acme),
    ...on(idsOf(acme), approver),
    ...on(
      [sanne.id],
      ["can_view", "owner", "account_approver", "can_manage_time"],
    ),
  },
};
/** alice, an Administrator, who is no Worker. */
const alice = { email: "alice@example.com", grants: administratorGrants() };
/** paula, a Payroll manager of Acme Construction: she may view its Workers. */
const paula = {
  email: "paula@example.com",
  grants: on(idsOf(acme), ["can_view"]),
};

/** The sections strip, if it shows. */
const strip = () => screen.queryByRole("navigation", { name: "Sections" });
/** The App header's Sections' names, once it shows. */
async function sectionsShown() {
  await screen.findByRole("heading", { name: "Time", level: 1 });
  const nav = strip();
  return nav
    ? within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent)
    : [];
}

describe("which sections each User has, and where / lands", () => {
  it.each([
    ["a Worker", worker, "/my-time-off", []],
    ["an Approver", tom, "/team", ["Team", "Approvals"]],
    [
      "an Approver who is also a Worker",
      approvingWorker,
      "/my-time-off",
      ["My time off", "Team", "Approvals"],
    ],
    [
      "an Administrator",
      alice,
      "/team",
      ["Team", "Approvals", "Policies", "Entitlements"],
    ],
  ])("%s lands on %s", async (_, user, landing, sections) => {
    renderAt("/", data, user);

    await waitFor(() => expect(location()).toBe(landing));
    expect(await sectionsShown()).toEqual(sections);
  });

  it("gives a Payroll manager no section, so / shows the empty state", async () => {
    renderAt("/", data, paula);

    expect(
      await screen.findByText("No workers on your accounts yet."),
    ).toBeVisible();
    expect(location()).toBe("/");
    expect(strip()).not.toBeInTheDocument();
  });

  it("tells an HR team member whose teams cover no Worker so", async () => {
    renderAt("/", data, {
      email: "helen@example.com",
      grants: { "app:worker": ["hr_team_member"] },
    });

    expect(
      await screen.findByText("Your HR teams cover no workers yet."),
    ).toBeVisible();
    expect(location()).toBe("/");
  });

  it("gives an Administrator who owns a Worker every section", async () => {
    const grants = administratorGrants();
    const asker = fakeAsker(grants);
    // The fake gives an Administrator no Worker of their own: sanne's is.
    const check = asker.check.bind(asker);
    asker.check = (object, relation, options) =>
      relation === "owner"
        ? Promise.resolve(object === `worker:${sanne.id}`)
        : check(object, relation, options);
    renderAt("/", data, { email: sanne.email, asker });

    await waitFor(() => expect(location()).toBe("/my-time-off"));
    expect(await sectionsShown()).toEqual([
      "My time off",
      "Team",
      "Approvals",
      "Policies",
      "Entitlements",
    ]);
  });

  it("finds the User's own Worker by their email, whatever its case", async () => {
    renderAt("/", data, {
      ...worker,
      email: sanne.email.toUpperCase(),
    });

    await waitFor(() => expect(location()).toBe("/my-time-off"));
  });

  it("gives no My time off to a User whose Worker FGA doesn't say they own", async () => {
    renderAt("/", data, { email: sanne.email, grants: tom.grants });

    await waitFor(() => expect(location()).toBe("/team"));
    expect(await sectionsShown()).toEqual(["Team", "Approvals"]);
  });

  it("gives no Team to an Approver whose only Worker is their own", async () => {
    renderAt("/", data, {
      email: sanne.email,
      grants: on(
        [sanne.id],
        ["can_view", "owner", "account_approver", "can_manage_time"],
      ),
    });

    await waitFor(() => expect(location()).toBe("/my-time-off"));
    expect(await sectionsShown()).toEqual([]);
  });

  it("gives Team to an Approver of a Worker Time's Copy doesn't hold yet", async () => {
    renderAt("/", data, {
      email: "wendy@example.com",
      grants: on([lagging], approver),
    });

    await waitFor(() => expect(location()).toBe("/team"));
  });
});

describe("Team's membership", () => {
  /** `grants`' fake asker, recording each `listViewable` relation asked. */
  function watched(grants: Grants) {
    const asker: Asker = fakeAsker(grants);
    const asked: (string | undefined)[] = [];
    const list = asker.listViewable.bind(asker);
    asker.listViewable = (type, cache, options) => {
      asked.push(`${type}#${options?.relation ?? "can_view"}`);
      return list(type, cache, options);
    };
    return { asker, asked };
  }

  it("is ListObjects on can_manage_time on worker", async () => {
    const { asker, asked } = watched(tom.grants);
    renderAt("/team", data, { email: tom.email, asker });

    await screen.findByRole("region", { name: "Team" });
    expect(asked.filter((each) => each?.startsWith("worker#"))).toEqual([
      "worker#can_manage_time",
    ]);
  });

  it("isn't asked for an Administrator", async () => {
    const { asker, asked } = watched(administratorGrants());
    renderAt("/team", data, { email: alice.email, asker });

    await screen.findByRole("region", { name: "Team" });
    expect(asked.filter((each) => each?.startsWith("worker#"))).toEqual([]);
  });
});

describe("a section that isn't the User's", () => {
  it.each([
    ["/policies", "an Approver", tom],
    ["/policies/default", "an Approver", tom],
    ["/entitlements", "a Worker", worker],
    ["/team", "a Worker", worker],
    ["/approvals", "a Worker", worker],
    ["/approvals", "a Payroll manager", paula],
    ["/team", "a Payroll manager", paula],
  ])("%s is Not permitted for %s", async (url, _, user) => {
    renderAt(url, data, user);

    expect(
      await screen.findByRole("heading", { name: /permitted/i }),
    ).toBeVisible();
  });

  it.each([
    ["an Approver", tom],
    ["a Payroll manager", paula],
  ])("/my-time-off redirects %s, who owns no Worker, to /", async (_, user) => {
    renderAt("/my-time-off", data, user);

    await waitFor(() => expect(location()).not.toBe("/my-time-off"));
    expect(location()).toBe(user === tom ? "/team" : "/");
  });
});

describe("the App header's Sections", () => {
  it("keeps only the current section's own search in its link", async () => {
    renderAt("/team?q=ann&decide&archived&page=2&timeoff=x", data, alice);

    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(within(nav).getByRole("link", { name: "Team" })).toHaveAttribute(
      "href",
      "/team?q=ann&decide&archived&page=2",
    );
    expect(within(nav).getByRole("link", { name: "Policies" })).toHaveAttribute(
      "href",
      "/policies",
    );
  });

  it("keeps no other section's search", async () => {
    renderAt("/my-time-off/2026?q=ann", data, approvingWorker);

    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(within(nav).getByRole("link", { name: "Team" })).toHaveAttribute(
      "href",
      "/team",
    );
    expect(
      within(nav).getByRole("link", { name: "My time off" }),
    ).toHaveAttribute("href", "/my-time-off");
  });
});

describe("Policies", () => {
  it("opens at the Default Policy", async () => {
    renderAt("/policies", data, alice);

    await waitFor(() => expect(location()).toBe("/policies/default"));
    expect(
      await screen.findByRole("searchbox", { name: "Search Policies" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("navigation", { name: "Policies" }),
    ).not.toBeInTheDocument();
  });

  it("keeps old Entitlements links and their query working", async () => {
    renderAt("/policies/entitlements?q=ann&view=carry-overs", data, alice);
    await waitFor(() =>
      expect(location()).toBe("/entitlements?q=ann&view=carry-overs"),
    );
    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(
      within(nav).getByRole("link", { name: "Entitlements" }),
    ).toHaveAttribute("href", "/entitlements?q=ann&view=carry-overs");
    expect(
      within(nav).getByRole("link", { name: "Policies" }),
    ).not.toHaveAttribute("aria-current");
  });
});

describe("the App header", () => {
  it.each([
    ["/my-time-off", approvingWorker, "My time off"],
    ["/team", alice, "Team"],
    ["/policies/default", alice, "Policies"],
    ["/entitlements", alice, "Entitlements"],
  ])(
    "heads %s with Time alone, its Section marked",
    async (url, user, current) => {
      renderAt(url, data, user);

      const nav = await screen.findByRole("navigation", { name: "Sections" });
      await waitFor(() =>
        expect(
          within(nav).getByRole("link", { name: current }),
        ).toHaveAttribute("aria-current", "page"),
      );
      expect(
        screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
      ).toEqual(["Time"]);
      expect(nav.closest("header")).toContainElement(
        screen.getByRole("heading", { name: "Time", level: 1 }),
      );
    },
  );

  it("draws no Sections for a User with one, still headed Time", async () => {
    renderAt("/my-time-off", data, worker);

    await screen.findByRole("heading", { name: "Time", level: 1 });
    expect(strip()).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("heads the empty state with Time", async () => {
    renderAt("/", data, paula);

    await screen.findByText("No workers on your accounts yet.");
    expect(
      screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
    ).toEqual(["Time"]);
  });
});
