import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createEntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server";
import {
  memberOf,
  secrets,
  twoPayrollProviders,
} from "../test/payroll-provider-members";
import { renderAt } from "../test/render";
import { acme, workerFixtures } from "../test/workers";
import { loader as legalEntities } from "./legal-entities";
import { loader as legalEntity } from "./legal-entity";
import { loader as holidays } from "./legal-entity-holidays";
import { loader as payGroups } from "./legal-entity-pay-groups";
import { loader as supplementaryCycles } from "./legal-entity-supplementary-cycles";
import { loader as payrollProviderChanges } from "./payroll-provider-changes";
import { loader as overseasBasis } from "./payroll-provider-overseas-basis";
import { loader as schedules } from "./schedules";
import { loader as payGroup } from "./schedules-pay-group";
import { loader as payGroupSchedules } from "./schedules-pay-group-schedules";

// A Payroll provider's member sees what it runs now, read-only: its Pay
// groups, their Live Schedules, and the Legal Entities that name it or have
// such a Pay group (ADR 0110). They're another company's people, so each
// case says what they don't see as well as what they do, in what a loader
// sends them as well as what a page shows.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

/** Sets today: Friday 11 December 2026. */
function onToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
}
onToday();
const world = await twoPayrollProviders(db, owner, data, "LU");
beforeEach(onToday);
afterEach(() => {
  vi.useRealTimers();
});

const member = memberOf(world.ours);

/** What `route`'s loader sends a User with `grants`, or its action answers. */
async function ask(
  route: (args: never) => unknown,
  params: Record<string, string>,
  {
    grants = member,
    search = "",
    form,
  }: {
    grants?: Grants;
    search?: string;
    form?: Record<string, string>;
  } = {},
) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context, grants);
  const url = new URL(`http://entities.poc.localhost/${search}`);
  const request = new Request(
    url,
    form && { method: "POST", body: new URLSearchParams(form) },
  );
  return (route as (args: unknown) => Promise<unknown>)({
    request,
    url,
    params,
    context,
  });
}

const refused = { init: { status: 403, statusText: "Not permitted" } };

/** Expects the page Not permitted. */
async function expectNotPermitted() {
  expect(
    await screen.findByRole("heading", { name: "Not permitted" }),
  ).toBeInTheDocument();
}

/** The Legal Entities list's rows, each its lines. */
async function listed() {
  const column = await screen.findByRole("region", { name: "Legal Entities" });
  const list = await within(column).findByRole("list", {
    name: "Legal Entities",
  });
  return within(list)
    .getAllByRole("link")
    .map((link) =>
      [...link.querySelectorAll("span span")].map((line) => line.textContent),
    );
}

/** The Schedules list's Legal Entities, each its name then its Pay groups'. */
async function listedSchedules() {
  const list = await screen.findByRole("list", { name: "Legal Entities" });
  return within(list)
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list)
    .map((item) => [
      item.getAttribute("aria-label"),
      ...within(item)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ]);
}

/** The tabs of the page `label` names, once it shows. */
const tabsOf = async (label: string) =>
  within(await screen.findByRole("navigation", { name: label }))
    .getAllByRole("link")
    .map((link) => link.textContent);

/** The labels of a page's details, and their values. */
const detail = (label: string) =>
  screen.getByText(label, { selector: "dt" }).nextElementSibling!;

describe("a Payroll provider's member, in the lists", () => {
  it("sees only the Legal Entities that name their provider or have a Pay group it runs, with nothing to add or filter by", async () => {
    renderAt("/entities", data, { grants: member });

    expect(await listed()).toEqual([
      [world.ownName, `Account ${world.account}`, "UK Payroll Team"],
      [world.partlyName, expect.any(String), "UK Payroll Team"],
    ]);
    expect(
      screen.queryByRole("combobox", { name: "Belongs to" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Add legal entity" }),
    ).not.toBeInTheDocument();
    expect(await tabsOf("Sections")).toEqual(["Legal Entities", "Schedules"]);
  });

  it("finds no other by searching its legal name or registration number", async () => {
    for (const query of [world.elsewhereName, `R${world.elsewhere}`]) {
      renderAt(`/entities?q=${encodeURIComponent(query)}`, data, {
        grants: member,
      });
      expect(
        await screen.findByText("No legal entities match", { exact: false }),
      ).toBeVisible();
    }
  });

  it("sees an Internal Legal Entity as Internal, never as an Employer of record", async () => {
    renderAt("/entities", data, { grants: memberOf(world.rival) });

    expect(await listed()).toContainEqual([
      world.elsewhereName,
      "Internal",
      "UK Payroll Team",
    ]);
  });

  it("sees only the Pay groups their provider runs among the Schedules, how far their Live Schedules run, and no Drafts", async () => {
    renderAt("/schedules", data, { grants: member });

    expect(await listedSchedules()).toEqual([
      [world.ownName, "Monthly", "Old monthly (archived)"],
      [world.partlyName, "Ours alone"],
    ]);
    const item = screen.getByRole("listitem", { name: world.ownName });
    expect(item).toHaveTextContent("Live to 31 Dec 2026");
    expect(item).not.toHaveTextContent("draft");
    expect(
      screen.queryByRole("link", { name: "Generate schedules" }),
    ).not.toBeInTheDocument();
  });

  it("is sent nothing of anything else", async () => {
    for (const list of [legalEntities, schedules]) {
      const sent = JSON.stringify(await ask(list, {}));
      expect(sent).toContain(world.ownName);
      expect(sent).not.toMatch(secrets);
      for (const id of [
        world.rival,
        world.rivals,
        world.rivalMonthly,
        world.elsewhere,
      ]) {
        expect(sent).not.toContain(id);
      }
    }
  });

  it("sees nothing as a member of a provider that runs nothing, or whose membership has ended", async () => {
    for (const grants of [memberOf("01KJ4M8Z2B3W5Q6R7T8V9PP005"), memberOf()]) {
      expect(await ask(legalEntities, {}, { grants })).toMatchObject({
        legalEntities: [],
      });
      expect(await ask(schedules, {}, { grants })).toMatchObject({
        legalEntities: [],
      });
    }
  });
});

describe("a Payroll provider's member, on a Legal Entity", () => {
  it("sees whom it belongs to, its Country, its Operations team, its registration number and the Pay groups their provider runs, and can change nothing", async () => {
    renderAt(`/entities/${world.own}`, data, { grants: member });

    const heading = await screen.findByRole("heading", {
      name: world.ownName,
      level: 2,
    });
    const page = within(heading.closest("article")!);
    expect(detail("Belongs to")).toHaveTextContent(`Account ${world.account}`);
    expect(
      page.queryByRole("link", { name: `Account ${world.account}` }),
    ).toBeNull();
    expect(detail("Country")).toHaveTextContent("Luxembourg");
    expect(detail("Operations team")).toHaveTextContent("UK Payroll Team");
    expect(detail("Registration number")).toHaveTextContent(`R${world.own}`);
    expect(detail("Pay group")).toHaveTextContent("Monthly");
    expect(page.queryByText("Payroll provider")).toBeNull();
    expect(await tabsOf("Legal entity")).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Holidays",
    ]);

    const rows = await page.findByRole("list", { name: "Pay groups" });
    expect(
      [...rows.querySelectorAll("[data-pay-group-name]")].map(
        (name) => name.textContent,
      ),
    ).toEqual(["Monthly"]);
    fireEvent.click(page.getByRole("switch", { name: "Show archived" }));
    expect(rows).toHaveTextContent("Old monthly");
    expect(rows).toHaveTextContent("1 supplementary cycle");
    expect(rows).not.toHaveTextContent(/Rival|Milestone set|Provider:/);
    expect(page.queryByRole("link", { name: /Edit|Add/ })).toBeNull();
    expect(page.queryByRole("button")).toBeNull();
  });

  it("sees one another provider runs, for the one Pay group theirs does, with no word of the other", async () => {
    renderAt(`/entities/${world.partly}`, data, { grants: member });

    const rows = await screen.findByRole("list", { name: "Pay groups" });
    expect(within(rows).getAllByRole("listitem")).toHaveLength(1);
    expect(rows).toHaveTextContent("Ours alone");
    expect(rows.closest("article")).not.toHaveTextContent(/Rival/);
  });

  it("sees its Supplementary cycles, on the Pay groups their provider runs alone, with no Milestone set", async () => {
    renderAt(`/entities/${world.own}/supplementary-cycles`, data, {
      grants: member,
    });

    const cycles = await screen.findByRole("list", {
      name: "Supplementary cycles",
    });
    expect(cycles).toHaveTextContent("Bonus");
    expect(cycles).toHaveTextContent("Quarterly");
    expect(cycles).not.toHaveTextContent(/Rival|Milestone set/);
    expect(within(cycles).queryByRole("button")).toBeNull();
  });

  it("sees its Holidays and Closures, and can't change them", async () => {
    const added = await data.addClosure(
      { party: "legalEntity", id: world.own },
      { date: "2026-12-24", name: "Christmas Eve" },
    );
    if (!added.ok) throw new Error(added.failure);
    renderAt(`/entities/${world.own}/holidays/2026`, data, { grants: member });

    const days = await screen.findByRole("list", { name: "Holidays" });
    expect(days).toHaveTextContent("Christmas Eve");
    expect(days).toHaveTextContent("Staff Day");
    expect(within(days).queryByRole("button")).toBeNull();
  });

  it("is sent nothing of its other Pay groups, who runs them, its Workers, Drafts or Milestone sets", async () => {
    for (const [tab, id] of [
      [legalEntity, world.own],
      [payGroups, world.own],
      [supplementaryCycles, world.own],
      [holidays, world.own],
      [legalEntity, world.partly],
      [payGroups, world.partly],
      [supplementaryCycles, world.partly],
      [holidays, world.partly],
    ] as const) {
      const sent = JSON.stringify(await ask(tab, { id }));
      expect(sent).not.toMatch(secrets);
      for (const other of [
        world.rival,
        world.rivals,
        world.rivalMonthly,
        world.rivalBonus,
      ]) {
        expect(sent).not.toContain(other);
      }
    }
  });

  it.each([
    ["its Workers", `/entities/${world.own}/workers`],
    [
      "one Pay group's Workers",
      `/entities/${world.own}/workers?pay-group=${world.monthly}`,
    ],
    ["its Changes", `/entities/${world.own}/changes`],
    ["its Edit", `/entities/${world.own}/edit`],
    ["Add pay group", `/entities/${world.own}/pay-groups/new`],
    [
      "a Pay group's Edit",
      `/entities/${world.own}/pay-groups/${world.monthly}/edit`,
    ],
    [
      "Add supplementary cycle",
      `/entities/${world.own}/pay-groups/${world.monthly}/supplementary-cycles/new`,
    ],
    [
      "a Supplementary cycle's Edit",
      `/entities/${world.own}/pay-groups/${world.monthly}/supplementary-cycles/${world.bonus}/edit`,
    ],
    ["one their provider runs none of", `/entities/${world.elsewhere}`],
    [
      "that one's Supplementary cycles",
      `/entities/${world.elsewhere}/supplementary-cycles`,
    ],
    ["that one's Holidays", `/entities/${world.elsewhere}/holidays`],
    ["that one's Workers", `/entities/${world.elsewhere}/workers`],
    ["Add legal entity", "/entities/new"],
    ["the Payroll Providers", "/providers"],
    ["their own Payroll provider", `/providers/${world.ours}`],
    [
      "their own Payroll provider's Members",
      `/providers/${world.ours}/members`,
    ],
    [
      "their own Payroll provider's Overseas basis",
      `/providers/${world.ours}/overseas-basis`,
    ],
    [
      "another Payroll provider's Overseas basis",
      `/providers/${world.rival}/overseas-basis`,
    ],
    ["another Payroll provider's Changes", `/providers/${world.rival}/changes`],
    [
      "their own Payroll provider's Holidays",
      `/providers/${world.ours}/holidays`,
    ],
    [
      "their own Payroll provider's Changes",
      `/providers/${world.ours}/changes`,
    ],
    ["the Milestones", "/milestones"],
    ["the Settings", "/settings"],
    ["the Operations teams", "/teams"],
    ["the Working weeks", "/settings/working-weeks"],
  ])("is Not permitted %s, by its address", async (_, url) => {
    renderAt(url, data, { grants: member });

    await expectNotPermitted();
  });
});

describe("a Payroll provider's member, on a Pay group's Schedules", () => {
  /** The timeline's rows, those without a Schedule too. */
  async function rows() {
    const pane = within(
      await screen.findByRole("region", { name: "Selected pay group" }),
    );
    const table = await pane.findByRole("table", { name: "Schedules" });
    fireEvent.click(
      pane.getByRole("switch", { name: "Periods without a schedule" }),
    );
    return within(table)
      .getAllByRole("row")
      .filter((row) => row.querySelector("[data-pay-period]"));
  }
  const rowOf = (all: HTMLElement[], cycle: string, label: string) =>
    all.find(
      (row) =>
        row.querySelector("[data-cycle]")!.textContent === cycle &&
        row.querySelector("[data-label]")!.textContent!.includes(label),
    )!;

  it("sees the Live ones, of its Regular cycle, Supplementary cycles and Off-cycles, and no Draft, Superseded version, approver or Pay run", async () => {
    renderAt(`/schedules/${world.monthly}`, data, { grants: member });

    const all = await rows();
    const december = rowOf(all, "Regular", "Dec 2026");
    expect(december).toHaveAttribute("data-status", "live");
    expect(december.querySelector("[data-milestones]")).toHaveTextContent(
      /Funding .*Pay date/,
    );
    expect(rowOf(all, "Regular", "Jan 2027")).toHaveAttribute(
      "data-status",
      "none",
    );
    expect(
      all
        .filter((row) => row.textContent.includes("Bonus"))
        .map((row) => row.dataset.status),
    ).toContain("live");
    expect(rowOf(all, "Off-cycle", "Retention")).toHaveAttribute(
      "data-status",
      "live",
    );
    expect(rowOf(all, "Off-cycle", "Unapproved")).toHaveAttribute(
      "data-status",
      "none",
    );
    expect(all.map((row) => row.dataset.status)).not.toContain("draft");

    fireEvent.click(within(december).getByRole("button", { name: "Dec 2026" }));
    const versions = [...document.querySelectorAll("[data-version]")];
    expect(versions.map((row) => row.getAttribute("data-version"))).toEqual([
      "2",
    ]);
    expect(versions[0]).toHaveTextContent("Approved 11 Dec 2026");
    expect(screen.queryByRole("link", { name: /Pay run/ })).toBeNull();
    expect(await tabsOf("Pay group")).toEqual(["Schedules"]);
    expect(
      screen.queryByRole("button", { name: /Approve|Discard|Add off-cycle/ }),
    ).toBeNull();
  });

  it("sees whom it's for and who operates it, with no Payroll provider or Milestone set, in its settings panels too", async () => {
    renderAt(`/schedules/${world.monthly}`, data, { grants: member });

    await screen.findByRole("table", { name: "Schedules" });
    expect(detail("Belongs to")).toHaveTextContent(`Account ${world.account}`);
    expect(detail("Operations team")).toHaveTextContent("UK Payroll Team");
    for (const label of ["Payroll provider", "Milestone set"]) {
      expect(screen.queryByText(label, { selector: "dt" })).toBeNull();
    }
    for (const name of ["Bonus", "Retention"]) {
      fireEvent.click(screen.getByRole("button", { name: `${name} settings` }));
      const panel = await screen.findByRole("dialog", { name });
      expect(panel).toHaveTextContent(name);
      expect(panel).not.toHaveTextContent("Milestone set");
      expect(within(panel).queryByRole("button")).toBeNull();
      fireEvent.keyDown(panel, { key: "Escape" });
    }
  });

  it("is sent nothing of its Drafts, Superseded versions, Milestone sets, approvers or Workers", async () => {
    for (const payGroupId of [world.monthly, world.ourMonthly]) {
      for (const route of [payGroup, payGroupSchedules]) {
        const sent = JSON.stringify(await ask(route, { payGroupId }));
        expect(sent).not.toMatch(secrets);
        expect(sent).not.toContain(world.rival);
      }
    }
  });

  it.each([
    ["another provider's, of a Legal Entity theirs runs", world.rivals],
    ["another provider's, of one theirs runs part of", world.rivalMonthly],
    ["another provider's, of one theirs runs none of", world.elsewhereMonthly],
    ["its Generations", `${world.monthly}/generations`],
    ["its Changes", `${world.monthly}/changes`],
    ["its Generate", `${world.monthly}/generate`],
    ["Generate", "generate"],
  ])("is Not permitted %s, by its address", async (_, page) => {
    renderAt(`/schedules/${page}`, data, { grants: member });

    await expectNotPermitted();
  });
});

describe("a Payroll provider's Overseas basis", () => {
  it("is on its page and in its History, which an Administrator is sent and its member is refused", async () => {
    const administrator: Grants = {
      ...member,
      "platform:poc": ["administrator"],
    };
    for (const route of [overseasBasis, payrollProviderChanges]) {
      const params = { id: world.ours };
      const sent = JSON.stringify(
        await ask(route, params, { grants: administrator }),
      );
      expect(sent).toContain("Secret reference");
      expect(sent).toContain("Secret note");
      await expect(ask(route, params)).rejects.toMatchObject(refused);
    }
  });
});

describe("a Payroll provider's member, by any route's address", () => {
  /** Every route, so that a new one is checked with no line added here. */
  const routes = Object.entries(
    import.meta.glob<{
      loader?: (args: never) => unknown;
      action?: (args: never) => unknown;
    }>(["./*.tsx", "!./*.test.tsx"], { eager: true }),
  ).map(([file, route]) => ({ name: file.slice(2, -4), ...route }));
  /** The loaders that give them something, each checked above. */
  const seen = [
    "home",
    "legal-entities",
    "legal-entity",
    "legal-entity-holidays",
    "legal-entity-pay-groups",
    "legal-entity-supplementary-cycles",
    "not-found",
    "schedules",
    "schedules-pay-group",
    "schedules-pay-group-schedules",
    "sections",
  ];
  /** What their provider runs, and is: the records nearest to being theirs. */
  const idOf = (name: string) =>
    name.startsWith("payroll-provider") ? world.ours : world.own;
  const paramsOf = (name: string) => ({
    id: idOf(name),
    payGroupId: world.monthly,
    cycleId: world.bonus,
  });

  it.each(routes.filter(({ action }) => action))(
    "is refused $name's action, whatever it's asked",
    async ({ name, action }) => {
      for (const intent of ["", "archive", "add", "approve", "remove"]) {
        await expect(
          ask(action!, paramsOf(name), { form: { intent } }),
        ).rejects.toMatchObject(refused);
      }
    },
  );

  it.each(routes.filter(({ name, loader }) => loader && !seen.includes(name)))(
    "is refused $name's loader",
    async ({ name, loader }) => {
      await expect(ask(loader!, paramsOf(name))).rejects.toMatchObject(refused);
    },
  );
});

describe("a Pay group that changes provider", () => {
  /** Runs `change` on a pair of providers of its own, in `country`. */
  async function changing(country: "BE" | "DK") {
    const own = await twoPayrollProviders(db, owner, data, country);
    const grants = memberOf(own.ours);
    await expect(
      ask(payGroupSchedules, { payGroupId: own.monthly }, { grants }),
    ).resolves.toBeDefined();
    return { ...own, grants, rivalGrants: memberOf(own.rival) };
  }

  it("leaves the old one's members at once, its past Schedules too, and goes to the new one's, when its Legal Entity does", async () => {
    const own = await changing("BE");
    const { legalName, country, region, registrationNumber, operationsTeam } =
      (await data.findLegalEntity(own.own))!;

    const saved = await data.editLegalEntity(own.own, {
      legalName,
      country,
      region,
      registrationNumber,
      operationsTeamId: operationsTeam!.id,
      payrollProviderId: own.rival,
    });
    expect(saved.ok).toBe(true);

    for (const route of [payGroup, payGroupSchedules]) {
      await expect(
        ask(route, { payGroupId: own.monthly }, { grants: own.grants }),
      ).rejects.toMatchObject(refused);
      await expect(
        ask(route, { payGroupId: own.monthly }, { grants: own.rivalGrants }),
      ).resolves.toBeDefined();
    }
    await expect(
      ask(legalEntity, { id: own.own }, { grants: own.grants }),
    ).rejects.toMatchObject(refused);
    for (const list of [legalEntities, schedules]) {
      const sent = JSON.stringify(await ask(list, {}, { grants: own.grants }));
      expect(sent).toContain(own.partly);
      expect(sent).not.toContain(own.own);
    }
  });

  it("leaves them when it names another itself, and its Legal Entity stays while it names theirs", async () => {
    const own = await changing("DK");
    await owner
      .updateTable("payGroups")
      .set({ payrollProviderId: own.rival })
      .where("id", "in", [own.monthly, own.ourMonthly])
      .execute();

    await expect(
      ask(
        payGroupSchedules,
        { payGroupId: own.monthly },
        { grants: own.grants },
      ),
    ).rejects.toMatchObject(refused);
    const page = JSON.stringify(
      await ask(payGroups, { id: own.own }, { grants: own.grants }),
    );
    expect(page).toContain(own.old);
    expect(page).not.toContain(own.monthly);
    // It named theirs for that Pay group alone.
    await expect(
      ask(legalEntity, { id: own.partly }, { grants: own.grants }),
    ).rejects.toMatchObject(refused);
  });
});

describe("someone who is a Payroll provider's member and more", () => {
  const { addLegalEntity, addPayGroup, addWorker } = workerFixtures(db, owner);

  it("sees, as an Account's Payroll manager too, all of its Legal Entities, and only their provider's part of the rest", async () => {
    const grants: Grants = {
      ...member,
      [`account:${world.account}`]: ["can_view", "can_view_legal_entities"],
    };

    const whole = JSON.stringify(
      await ask(payGroups, { id: world.own }, { grants }),
    );
    expect(whole).toContain(world.rivals);
    expect(whole).toContain(world.monthly);
    const part = JSON.stringify(
      await ask(payGroups, { id: world.partly }, { grants }),
    );
    expect(part).toContain(world.ourMonthly);
    expect(part).not.toContain(world.rivalMonthly);
    const list = JSON.stringify(await ask(schedules, {}, { grants }));
    expect(list).toContain(world.rivals);
    expect(list).toContain(world.ourMonthly);
    expect(list).not.toContain(world.rivalMonthly);
  });

  it("filters by their Account, and by no other they see a Legal Entity of", async () => {
    const grants: Grants = {
      ...member,
      [`account:${world.account}`]: ["can_view", "can_view_legal_entities"],
    };
    const ofTheirs = JSON.stringify(
      await ask(
        legalEntities,
        {},
        { grants, search: `?belongs-to=${world.account}` },
      ),
    );
    expect(ofTheirs).toContain(world.ownName);
    expect(ofTheirs).not.toContain(world.partlyName);
    const { belongsTo } = (await data.findLegalEntity(world.partly))!;
    await expect(
      ask(
        legalEntities,
        {},
        { grants, search: `?belongs-to=${belongsTo!.id}` },
      ),
    ).rejects.toMatchObject({ status: 302 });
  });

  it("sees, as its Employer of record's Payroll manager too, their Accounts' Workers and the Pay groups of both", async () => {
    const id = await addLegalEntity();
    const theirs = await addPayGroup(id, "Employs");
    const run = await addPayGroup(id, "Runs");
    const neither = await addPayGroup(id, "Neither");
    await owner
      .updateTable("payGroups")
      .set({ payrollProviderId: world.ours })
      .where("id", "=", run)
      .execute();
    await addWorker("Grace Hopper", { payGroupId: theirs });
    await addWorker("Alan Turing", {
      payGroupId: run,
      accountId: world.account,
    });
    const grants: Grants = {
      ...member,
      [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
    };

    renderAt(`/entities/${id}/workers`, data, { grants });
    const workers = await screen.findByRole("list", { name: "Workers" });
    expect(workers).toHaveTextContent("Grace Hopper");
    expect(workers).not.toHaveTextContent("Alan Turing");
    expect(await tabsOf("Legal entity")).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
    ]);
    const tab = JSON.stringify(await ask(payGroups, { id }, { grants }));
    expect(tab).toContain(theirs);
    expect(tab).toContain(run);
    expect(tab).not.toContain(neither);
    for (const payGroupId of [theirs, run]) {
      await expect(
        ask(payGroupSchedules, { payGroupId }, { grants }),
      ).resolves.toBeDefined();
    }
    await expect(
      ask(payGroupSchedules, { payGroupId: neither }, { grants }),
    ).rejects.toMatchObject(refused);
  });

  it("isn't shown another Account's Pay group for a Misassigned Worker of theirs in it", async () => {
    await addWorker("Misassigned", { payGroupId: world.rivals });
    const grants: Grants = {
      ...member,
      [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
    };

    expect(JSON.stringify(await ask(schedules, {}, { grants }))).not.toContain(
      world.rivals,
    );
    await expect(
      ask(payGroupSchedules, { payGroupId: world.rivals }, { grants }),
    ).rejects.toMatchObject(refused);
  });

  it("sees what each of their providers runs", async () => {
    const both = memberOf(world.ours, world.rival);
    const list = JSON.stringify(await ask(schedules, {}, { grants: both }));
    for (const id of [
      world.monthly,
      world.rivals,
      world.ourMonthly,
      world.rivalMonthly,
      world.elsewhereMonthly,
    ]) {
      expect(list).toContain(id);
    }
  });
});
