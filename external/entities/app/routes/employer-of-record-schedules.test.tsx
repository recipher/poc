import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Country } from "@poc/ui/lib/countries";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";
import { acme, brightside, workerFixtures } from "../test/workers";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// An Account's Owner and Payroll managers see, in the Schedules list, the
// Internal Pay groups their EOR workers are in, and open their Live
// Schedules, read-only, as their Employer of record's (ADR 0064): never
// its Drafts, nor its other Pay groups.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const { addLegalEntity, addPayGroup, addWorker, changeWorker } = workerFixtures(
  db,
  owner,
);

/** A Payroll manager of Acme Construction, as the model gives them. */
const payrollManager: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

/**
 * The Schedules list's Legal Entities, each as its legal name then its Pay
 * groups' names, once it shows.
 */
async function listed() {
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

describe("the Schedules list, for a Payroll manager", () => {
  it("lists an Internal Legal Entity with only the Pay groups their Workers are in", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly");
    await addPayGroup(id, "Fortnightly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    await addWorker("Grace Hopper", {
      payGroupId: weekly,
      accountId: brightside,
    });
    renderAt(`/schedules?q=${id}`, data, { grants: payrollManager });

    expect(await listed()).toEqual([[`Payroll ${id} Ltd`, "Monthly"]]);
  });

  it.each([
    ["only another Account's Workers", { accountId: brightside }],
    ["only Unallocated Workers", { accountId: null }],
    ["only Archived Workers", { archived: true }],
  ] as const)("leaves out one paying %s", async (_, worker) => {
    const id = await addLegalEntity();
    await addWorker("Grace Hopper", {
      payGroupId: await addPayGroup(id, "Monthly"),
      ...worker,
    });
    renderAt(`/schedules?q=${id}`, data, { grants: payrollManager });

    expect(
      await screen.findByText("No legal entities match", { exact: false }),
    ).toBeVisible();
  });
});

describe("the Schedules list, for an Administrator", () => {
  it("lists every Pay group of an Internal Legal Entity", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    await addWorker("Ada Lovelace", { payGroupId: monthly });
    renderAt(`/schedules?q=${id}`, data);

    expect(await listed()).toEqual([
      [`Payroll ${id} Ltd`, "Monthly", "Weekly"],
    ]);
  });
});

describe("the Schedules list, for a Workforce manager", () => {
  it("leaves out an Internal Legal Entity paying their Account's Workers", async () => {
    const id = await addLegalEntity();
    await addWorker("Ada Lovelace", {
      payGroupId: await addPayGroup(id, "Monthly"),
    });
    renderAt(`/schedules?q=${id}`, data, {
      grants: {
        "app:entities": ["can_view"],
        [`account:${acme}`]: ["can_view", "can_add_worker", "can_view_workers"],
      },
    });

    expect(
      await screen.findByText("No legal entities match", { exact: false }),
    ).toBeVisible();
  });
});

/** Today: Friday 11 December 2026, in Dec 2026. */
function onToday() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/**
 * An Internal Legal Entity in `country` whose Monthly Pay group's Dec 2026
 * is Live and Jan 2027 a Draft, paying Ada Lovelace of Acme Construction,
 * beside a second Pay group, Weekly, paying no one. Their ids and the
 * Legal Entity's legal name.
 */
async function liveAndDraft(country: Country) {
  const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
    owner,
    data,
    country,
  );
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(payGroupId), {
    from: "2026-12-01",
    to: "2027-01-01",
  });
  const [december] = await data.listSchedules(payGroupId);
  const approved = await data.approveSchedules(payGroupId, [
    december!.draft!.id,
  ]);
  if (!approved.ok) throw new Error(approved.failure);
  const ada = await addWorker("Ada Lovelace", { payGroupId });
  const { legalName } = await owner
    .selectFrom("legalEntities")
    .select("legalName")
    .where("id", "=", legalEntityId)
    .executeTakeFirstOrThrow();
  return {
    legalEntityId,
    legalName,
    payGroupId,
    ada,
    weekly: await addPayGroup(legalEntityId, "Weekly"),
  };
}

/** The chosen Pay group's pane. */
const pane = () => screen.findByRole("region", { name: "Selected pay group" });

/**
 * The Schedules timeline's rows, below its headings and months', once it
 * shows, those without a schedule too should `withoutSchedules` be set.
 */
async function gridRows({ withoutSchedules = false } = {}) {
  const grid = await within(await pane()).findByRole("table", {
    name: "Schedules",
  });
  if (withoutSchedules) {
    fireEvent.click(
      within(await pane()).getByRole("switch", {
        name: "Periods without a schedule",
      }),
    );
  }
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.querySelector("[data-pay-period]"));
}

/** Expects the page Not permitted. */
async function expectNotPermitted() {
  expect(
    await screen.findByRole("heading", { name: "Not permitted" }),
  ).toBeInTheDocument();
}

describe("an Employer of record's Pay group, for a Payroll manager", () => {
  onToday();

  it("is listed with how far its Live Schedules run, but not its Drafts", async () => {
    const { legalName } = await liveAndDraft("PT");
    renderAt(`/schedules?q=${encodeURIComponent(legalName)}`, data, {
      grants: payrollManager,
    });

    const item = await screen.findByRole("listitem", { name: legalName });
    expect(item).toHaveTextContent("Live to 31 Dec 2026");
    expect(item).not.toHaveTextContent("draft");
  });

  it("shows its Live Schedules, read-only, with no Drafts", async () => {
    const { payGroupId } = await liveAndDraft("ES");
    renderAt(`/schedules/${payGroupId}`, data, { grants: payrollManager });

    const [december, january] = await gridRows({ withoutSchedules: true });
    expect(december).toHaveAttribute("data-status", "live");
    expect(january).toHaveAttribute("data-status", "none");
    expect(within(await pane()).queryAllByRole("checkbox")).toEqual([]);
    for (const action of [/Generate/, /Approve/, /Discard/]) {
      expect(
        within(await pane()).queryByRole("link", { name: action }),
      ).toBeNull();
      expect(
        within(await pane()).queryByRole("button", { name: action }),
      ).toBeNull();
    }
    expect(
      screen.queryByRole("link", { name: "Generate schedules" }),
    ).toBeNull();
    const tabs = within(
      screen.getByRole("navigation", { name: "Pay group" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Schedules"]);
    // Whom its Legal Entity belongs to, who runs it and who operates it
    // are its own Accounts' alone (ADR 0064).
    for (const label of ["Belongs to", "Payroll provider", "Operations team"]) {
      expect(screen.queryByText(label)).toBeNull();
    }
    // Its Pay groups tab is the Legal Entity's alone.
    const payDates = screen.getByText("Pay dates").nextElementSibling!;
    expect(within(payDates as HTMLElement).queryByRole("link")).toBeNull();
  });

  it.each(["generations", "changes", "generate"])(
    "is Not permitted its %s by its address",
    async (page) => {
      const { payGroupId } = await liveAndDraft("IT");
      renderAt(`/schedules/${payGroupId}/${page}`, data, {
        grants: payrollManager,
      });

      await expectNotPermitted();
    },
  );

  it("is Not permitted the Legal Entity's other Pay groups", async () => {
    const { weekly } = await liveAndDraft("GR");
    renderAt(`/schedules/${weekly}`, data, { grants: payrollManager });

    await expectNotPermitted();
  });

  it.each([
    ["Archived", { archived: true }],
    ["moved to another Account", { accountId: brightside }],
    ["Unallocated", { accountId: null }],
    ["moved to another of its Pay groups", "weekly"],
  ] as const)(
    "is Not permitted once their last Worker there is %s",
    async (_, change) => {
      const { payGroupId, ada, weekly } = await liveAndDraft("CY");
      await changeWorker(
        ada,
        change === "weekly" ? { payGroupId: weekly } : change,
      );
      renderAt(`/schedules/${payGroupId}`, data, { grants: payrollManager });

      await expectNotPermitted();
    },
  );
});

describe("an Employer of record's Pay group, for an Account's Owner", () => {
  onToday();

  it("shows its Live Schedules, with no Drafts", async () => {
    const { payGroupId } = await liveAndDraft("SI");
    renderAt(`/schedules/${payGroupId}`, data, {
      grants: {
        "app:entities": ["can_view"],
        [`account:${acme}`]: [
          "can_view",
          "can_add_worker",
          "can_view_workers",
          "can_view_legal_entities",
        ],
      },
    });

    const [december, january] = await gridRows({ withoutSchedules: true });
    expect(december).toHaveAttribute("data-status", "live");
    expect(january).toHaveAttribute("data-status", "none");
  });
});

describe("an Employer of record's Pay group, for another Account's user", () => {
  onToday();

  it("is Not permitted", async () => {
    const { payGroupId } = await liveAndDraft("MT");
    renderAt(`/schedules/${payGroupId}`, data, {
      grants: {
        "app:entities": ["can_view"],
        [`account:${brightside}`]: ["can_view", "can_view_legal_entities"],
      },
    });

    await expectNotPermitted();
  });
});

describe("an Employer of record's Pay group, for an Administrator", () => {
  onToday();

  it("shows its Drafts, to approve", async () => {
    const { payGroupId } = await liveAndDraft("HR");
    renderAt(`/schedules/${payGroupId}`, data);

    const [, january] = await gridRows();
    expect(january).toHaveAttribute("data-status", "draft");
    expect(
      within(await pane()).getAllByRole("checkbox").length,
    ).toBeGreaterThan(0);
  });
});
