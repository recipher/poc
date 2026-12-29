import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { addDays } from "../lib/days";
import { noCarryOver } from "../lib/policies";
import { toolFixtures } from "../test/tool-fixtures";
import { location, renderAt } from "../test/render";
import {
  choose,
  chosen,
  review,
  row,
  type Scope,
  setupPage,
  type,
} from "../test/policy-setup";
import { press } from "../test/press";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// Starting a Country Policy from its Country's template (ADR 0120). The cases run in order: Chile's is adopted by one,
// which adds the Types the ones after it reuse.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const render = (at: string) =>
  renderAt(at, data, { email: alice.email, policies, entitlements });

/** Opens the page that sets up `country`'s Policy, or an Account's in it. */
async function setUp(country: string, account?: string) {
  render(`/policies/set-up/${country}${account ? `/${account}` : ""}`);
  return setupPage();
}

/** Starts from the template `page` offers. */
const fromTemplate = (page: Scope) =>
  fireEvent.click(page.getByRole("radio", { name: /template/ }));

const typeNamed = async (name: string) =>
  (await policies.listTypes()).find((type) => type.name === name);

describe("starting a Country Policy from its template", () => {
  it("offers it beside nothing and a copy only where the Country has one, and to no Account", async () => {
    const chile = await setUp("CL");
    expect(
      await chile.findByRole("radio", { name: /^Chile’s template/ }),
    ).not.toBeChecked();
    expect(chile.getByRole("radio", { name: /^Nothing/ })).toBeChecked();
  });

  it("offers none for a Country without one", async () => {
    const rwanda = await setUp("RW");
    expect(rwanda.queryByRole("radio", { name: /template/ })).toBeNull();
  });

  it("offers none to an Account Policy", async () => {
    const account = await setUp("CL", seededAccount("Acme Construction"));
    expect(account.queryByRole("radio", { name: /template/ })).toBeNull();
  });

  it("shows its sources with their dates, that nobody reviewed it legally, what it can't hold and what to do for each Worker", async () => {
    const page = await setUp("CL");
    fromTemplate(page);

    expect(
      page.getByText(/^Nobody has reviewed this legally/),
    ).toBeInTheDocument();
    const list = (name: string) => within(page.getByRole("list", { name }));
    const [first] = list("Sources").getAllByRole("listitem");
    expect(first).toHaveTextContent(/Código del Trabajo/);
    expect(first).toHaveTextContent(/checked 28 Dec 2026/);
    expect(within(first!).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/www\.dt\.gob\.cl\//),
    );
    expect(
      list("What the Policy can’t hold").getByText(/Magallanes, Aysén/),
    ).toBeInTheDocument();
    expect(
      list("What to do for each Worker").getByText(/other employers before/),
    ).toBeInTheDocument();
  });

  it("goes back to nothing, dropping what the template set", async () => {
    const page = await setUp("CL");
    fromTemplate(page);
    expect(
      page.getByRole("button", { name: "Review 8 changes" }),
    ).toBeVisible();

    fireEvent.click(page.getByRole("radio", { name: /^Nothing/ }));

    expect(
      page.getByRole("button", { name: "Review 0 changes" }),
    ).toBeVisible();
    expect(page.queryByRole("listitem", { name: "Marriage leave" })).toBeNull();
  });

  it("lets a setting be changed first, says how many Workers it reaches, and adds an ordinary Policy whose Changes say where it's from", async () => {
    const page = await setUp("CL");
    fromTemplate(page);
    type(await choose(page, "Marriage leave"), "Allowance", "6");
    await review(page);
    // Catalina Muñoz is the one Worker in Chile.
    expect(
      await page.findByText(/^It reaches 1 Worker as soon as it’s added/),
    ).toBeInTheDocument();
    expect(
      await policies.policyAt({ country: "CL", region: null, accountId: null }),
    ).toBeUndefined();
    await press(page, "Add Policy");

    await waitFor(() => expect(location()).toBe("/policies/CL"));
    const marriage = await typeNamed("Marriage leave");
    const policy = await policies.policyAt({
      country: "CL",
      region: null,
      accountId: null,
    });
    expect(policy).toMatchObject({
      template: { code: "CL", version: 1 },
      leaveYear: { from: "startDate", months: 0 },
      entries: { [marriage!.id]: { counting: { gives: { allowance: 6 } } } },
    });
    expect(Object.keys(policy!.entries)).toHaveLength(6);
  });

  it("says in the Policy's Changes which template it was adopted from", async () => {
    // The first of its Changes, before its Types and its settings.
    render("/policies/CL?view=changes&changes-page=2");
    expect(
      await screen.findByText("Chile’s template, version 1"),
    ).toBeInTheDocument();
  });

  it("points out a Type that's Archived, and adds the rest without it", async () => {
    const sickness = await typeNamed("Sickness");
    await policies.setTypeArchived(sickness!.id, true, setUpDay);
    const page = await setUp("DK");
    fromTemplate(page);

    expect(
      page.getByText(/^Sickness is Archived, so this leaves it out/),
    ).toBeInTheDocument();
    await review(page);
    await press(page, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/DK"));
    expect(
      Object.keys(
        (await policies.policyAt({
          country: "DK",
          region: null,
          accountId: null,
        }))!.entries,
      ),
    ).toHaveLength(4);
  });
});

describe("a setup whose Types come into calendar days", () => {
  it("says before it's added how many Workers' Time off it counts again, from a template and from a copy", async () => {
    // Annual leave in Working days for everyone, and a Worker in Uruguay and
    // one in the Philippines, each with a Friday to Monday of it next August.
    const team = await toolFixtures();
    const annual = await typeNamed("Annual leave");
    const { id: base } = await policies.defaultPolicy();
    await policies.setPolicyType(
      base,
      annual!.id,
      {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 2,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    const august = Number(new Date().getUTCFullYear()) + 1;
    const friday = Array.from(
      { length: 7 },
      (_, day) => `${august}-08-0${day + 1}`,
    ).find((date) => new Date(date).getUTCDay() === 5)!;
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: annual!.id, firstDay: friday, lastDay: addDays(friday, 3) },
      `${august - 1}-12-01`,
    );
    const isIn = (country: Country) =>
      db
        .updateTable("workerCopies")
        .set({ country })
        .where("id", "=", worker.id)
        .execute();
    await isIn("UY");
    const uruguay = await setUp("UY");
    fromTemplate(uruguay);
    await review(uruguay);

    const note = (page: Scope) =>
      page.findByRole("note", { name: "Once this Policy is added" });
    expect(await note(uruguay)).toHaveTextContent(
      /Once this Policy is added, Annual leave counts other days:This affects 1 Worker: /,
    );
    await press(uruguay, "Add Policy");
    await waitFor(() => expect(location()).toBe("/policies/UY"));

    await isIn("PH");
    await team.added(
      worker,
      {
        typeId: annual!.id,
        firstDay: addDays(friday, 7),
        lastDay: addDays(friday, 10),
      },
      `${august - 1}-12-01`,
    );
    cleanup();
    const philippines = await setUp("PH");
    const start = await chosen(philippines, "Start from");
    fireEvent.click(start.getByRole("radio", { name: /^A copy/ }));
    await chooseOption(start, "Policy to copy", "Uruguay");
    await start.findByText(/^Copies/);
    await review(philippines);
    expect(await note(philippines)).toHaveTextContent(
      /This affects 1 Worker: /,
    );
  });
});

describe("a template's settings the same as those above", () => {
  it("are said to be the same, never struck through as a change", async () => {
    const page = await setUp("SK");
    fromTemplate(page);
    expect(row(page, "Holidays").getByText("Set here, the same")).toBeVisible();
    expect(row(page, "Holidays").getByRole("button")).not.toHaveAccessibleName(
      /changed/,
    );

    await review(page);
    const holidays = within(page.getByRole("list", { name: "Changes" }))
      .getByText("Holidays")
      .closest("li")!;
    expect(holidays).toHaveTextContent(/^HolidaysFixedThe same as Default$/);
  });
});
