import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import type { Grants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createEntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server";
import { action as archiveLegalEntity } from "./legal-entity";
import { action as editLegalEntity } from "./legal-entity-edit";
import { action as addLegalEntity } from "./legal-entity-new";
import { action as changeClosures } from "./legal-entity-holidays";
import { action as archivePayGroup } from "./legal-entity-pay-groups";
import { action as archiveMilestoneSet } from "./milestone-set";
import { action as editMilestoneSet } from "./milestone-set-edit";
import { action as addMilestoneSet } from "./milestone-set-new";
import { action as revertMilestoneSet } from "./milestone-set-version";
import { action as archiveOperationsTeam } from "./operations-team";
import { action as editOperationsTeam } from "./operations-team-edit";
import { action as changeOperationsTeamMembers } from "./operations-team-members";
import { action as addOperationsTeam } from "./operations-team-new";
import { action as editPayGroup } from "./pay-group-edit";
import { action as addPayGroup } from "./pay-group-new";
import { action as archivePayrollProvider } from "./payroll-provider";
import { action as changePayrollProviderMembers } from "./payroll-provider-members";
import { action as changeOverseasBasis } from "./payroll-provider-overseas-basis";
import { action as addSupplementaryCycle } from "./supplementary-cycle-new";
import { action as archiveSupplementaryCycle } from "./legal-entity-supplementary-cycles";
import { action as editPayrollProvider } from "./payroll-provider-edit";
import { action as changePayrollProviderDays } from "./payroll-provider-holidays";
import { action as addPayrollProvider } from "./payroll-provider-new";
import { action as generate } from "./schedules-generate";
import { action as addOffCycle } from "./schedules-off-cycle";
import { action as approve } from "./schedules-pay-group-schedules";
import { action as changeWorkingWeek } from "./settings-working-weeks";
import { renderAt } from "../test/render";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// Entities checks Administrator itself (ADR 0062): its App gate lets in
// more than Administrators, so a User past it who isn't one may change
// nothing and sees none of our internal records.

const db = await testDb<DB>();
const data = createEntitiesData(
  db,
  { id: "auth0|bob", name: "Bob", email: "bob@example.com" },
  memoryPublisher(),
);

const owner = await testDb<DB>({ owner: true });

/** Recipher Ltd, an Internal Legal Entity. */
const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";

/** A seeded Milestone set's id. */
const { id: milestoneSet } = await owner
  .selectFrom("milestoneSets")
  .select("id")
  .orderBy("id")
  .limit(1)
  .executeTakeFirstOrThrow();

/** A seeded Pay group and its Legal Entity. */
const payGroup = await owner
  .selectFrom("payGroups")
  .select(["id", "legalEntityId"])
  .orderBy("id")
  .limit(1)
  .executeTakeFirstOrThrow();

/** A User past the App gate who isn't an Administrator. */
const notAdministrator: Grants = { "app:entities": ["can_view"] };

/** Acme Construction, an Account. */
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

/**
 * A Payroll manager of Acme Construction, who sees its Legal Entities but
 * isn't an Administrator.
 */
const payrollManager: Grants = {
  ...notAdministrator,
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

/**
 * Posts `form` to a route's server `action` at `params`, as a User with
 * `grants` (and `stale` ones, FGA's lagging reads), as a request by its
 * address would, with no page's controls in the way.
 */
function submit(
  action: (args: never) => unknown,
  params: Record<string, string>,
  grants: Grants,
  { stale }: { stale?: Grants } = {},
  form: Record<string, string> = {},
) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context, grants, { stale });
  const url = new URL("http://entities.poc.localhost/");
  const request = new Request(url, {
    method: "POST",
    body: new URLSearchParams(form),
  });
  return (action as (args: unknown) => Promise<unknown>)({
    request,
    url,
    params,
    context,
  });
}

describe("a User who isn't an Administrator", () => {
  it.each([
    ["the Payroll providers list", "/providers"],
    ["a Payroll provider", `/providers/${recipherPayroll}`],
    ["a Payroll provider's Members", `/providers/${recipherPayroll}/members`],
    [
      "a Payroll provider's Overseas basis",
      `/providers/${recipherPayroll}/overseas-basis`,
    ],
    ["a Payroll provider's Holidays", `/providers/${recipherPayroll}/holidays`],
    ["a Payroll provider's Changes", `/providers/${recipherPayroll}/changes`],
    ["Add payroll provider", "/providers/new"],
    ["a Payroll provider's Edit", `/providers/${recipherPayroll}/edit`],
    ["the Milestone sets list", "/milestones"],
    ["a Milestone set", `/milestones/${milestoneSet}`],
    ["a Milestone set's Versions", `/milestones/${milestoneSet}/versions`],
    ["a Milestone set's version", `/milestones/${milestoneSet}/versions/1`],
    ["a Milestone set's Changes", `/milestones/${milestoneSet}/changes`],
    ["Add milestone set", "/milestones/new"],
    ["a Milestone set's Edit", `/milestones/${milestoneSet}/edit`],
    ["the Operations teams", "/teams"],
    ["an Operations team's old address", "/settings/operations-teams/new"],
    ["Settings", "/settings"],
    ["Add operations team", "/teams/new"],
    ["an Operations team", `/teams/${ukPayrollTeam}`],
    ["an Operations team's Members", `/teams/${ukPayrollTeam}/members`],
    ["Edit operations team", `/teams/${ukPayrollTeam}/edit`],
    [
      "Used by's old address",
      `/settings/operations-teams/${ukPayrollTeam}/used-by`,
    ],
    ["an Operations team's Changes", `/teams/${ukPayrollTeam}/changes`],
    ["the Working weeks", "/settings/working-weeks"],
    ["Settings' Changes", "/settings/changes"],
    ["a Legal Entity's History", `/entities/${recipherLtd}/changes`],
    ["Add legal entity", "/entities/new"],
    ["a Legal Entity's Edit", `/entities/${recipherLtd}/edit`],
    ["Add pay group", `/entities/${recipherLtd}/pay-groups/new`],
    [
      "a Pay group's Edit",
      `/entities/${payGroup.legalEntityId}/pay-groups/${payGroup.id}/edit`,
    ],
    [
      "Add supplementary cycle",
      `/entities/${payGroup.legalEntityId}/pay-groups/${payGroup.id}/supplementary-cycles/new`,
    ],
    ["Generate", "/schedules/generate"],
    ["Generate on a Pay group", `/schedules/generate?payGroup=${payGroup.id}`],
    ["a Pay group's old Generate", `/schedules/${payGroup.id}/generate`],
    ["a Pay group's Generations", `/schedules/${payGroup.id}/generations`],
    ["a Pay group's Changes", `/schedules/${payGroup.id}/changes`],
  ])("is Not permitted %s, by its address", async (_, url) => {
    renderAt(url, data, { grants: notAdministrator });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["adding a Legal Entity", addLegalEntity, {}],
    ["editing a Legal Entity", editLegalEntity, { id: recipherLtd }],
    ["archiving a Legal Entity", archiveLegalEntity, { id: recipherLtd }],
    ["archiving a Pay group", archivePayGroup, { id: recipherLtd }],
    [
      "archiving a Supplementary cycle",
      archiveSupplementaryCycle,
      { id: recipherLtd },
    ],
    ["changing a Legal Entity's Closures", changeClosures, { id: recipherLtd }],
    ["adding a Pay group", addPayGroup, { id: recipherLtd }],
    [
      "editing a Pay group",
      editPayGroup,
      { id: payGroup.legalEntityId, payGroupId: payGroup.id },
    ],
    [
      "adding a Supplementary cycle",
      addSupplementaryCycle,
      { id: payGroup.legalEntityId, payGroupId: payGroup.id },
    ],
    ["generating Schedules", generate, {}],
    ["adding an Off-cycle", addOffCycle, { payGroupId: payGroup.id }],
    ["approving Schedules", approve, { payGroupId: payGroup.id }],
    ["adding a Payroll provider", addPayrollProvider, {}],
    [
      "editing a Payroll provider",
      editPayrollProvider,
      { id: recipherPayroll },
    ],
    [
      "archiving a Payroll provider",
      archivePayrollProvider,
      { id: recipherPayroll },
    ],
    [
      "changing a Payroll provider's members",
      changePayrollProviderMembers,
      { id: recipherPayroll },
    ],
    [
      "changing a Payroll provider's Overseas basis",
      changeOverseasBasis,
      { id: recipherPayroll },
    ],
    [
      "changing a Payroll provider's Closures",
      changePayrollProviderDays,
      { id: recipherPayroll },
    ],
    ["adding a Milestone set", addMilestoneSet, {}],
    ["editing a Milestone set", editMilestoneSet, { id: milestoneSet }],
    ["archiving a Milestone set", archiveMilestoneSet, { id: milestoneSet }],
    [
      "reverting a Milestone set",
      revertMilestoneSet,
      { id: milestoneSet, version: "1" },
    ],
    ["adding an Operations team", addOperationsTeam, {}],
    ["editing an Operations team", editOperationsTeam, { id: ukPayrollTeam }],
    [
      "changing an Operations team's members",
      changeOperationsTeamMembers,
      { id: ukPayrollTeam },
    ],
    [
      "archiving an Operations team",
      archiveOperationsTeam,
      { id: ukPayrollTeam },
    ],
    ["changing a Working week", changeWorkingWeek, {}],
  ] as const)("is refused %s", async (_, action, params) => {
    await expect(
      submit(action, params, notAdministrator),
    ).rejects.toMatchObject({
      init: { status: 403, statusText: "Not permitted" },
    });
  });

  it("is refused a write as a former Administrator, while FGA's reads lag", async () => {
    await expect(
      submit(
        archiveLegalEntity,
        { id: recipherLtd },
        notAdministrator,
        { stale: { "platform:poc": ["administrator"] } },
        { intent: "archive", legalName: "Recipher Ltd" },
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await data.findLegalEntity(recipherLtd)).toMatchObject({
      archived: false,
    });
  });
});

describe("the controls", () => {
  /** Today: Friday 11 December 2026, so Drafts can be approved. */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * A Pay group of a Legal Entity of Acme Construction, which its Payroll
   * manager may view, with Drafts for Dec 2026 and Jan 2027, and their
   * Generation.
   */
  async function drafted() {
    const added = await addSchedulablePayGroup(owner, data, "CY");
    await owner
      .updateTable("legalEntities")
      .set({ accountId: acme })
      .where("id", "=", added.legalEntityId)
      .execute();
    await holdCountryYears(owner, "CY", { 2026: {}, 2027: {} });
    const generated = await data.generateSchedules(
      regularCycleOf(added.payGroupId),
      {
        from: "2026-12-01",
        to: "2027-01-01",
      },
    );
    if (!generated.ok) throw new Error(generated.failure);
    return { ...added, generationId: generated.value.id };
  }

  /** The Sections's links, by name. */
  async function sections() {
    const strip = await screen.findByRole("navigation", { name: "Sections" });
    return within(strip)
      .getAllByRole("link")
      .map((link) => link.textContent);
  }

  it("leave an Administrator every section", async () => {
    renderAt("/entities", data);

    expect(await sections()).toEqual([
      "Legal Entities",
      "Payroll Providers",
      "Milestones",
      "Schedules",
      "Settings",
      "Operations Teams",
    ]);
  });

  it("show a User who isn't an Administrator only Legal Entities and Schedules", async () => {
    renderAt("/entities", data, { grants: notAdministrator });

    expect(await sections()).toEqual(["Legal Entities", "Schedules"]);
  });

  it("hide Add legal entity from a User who isn't an Administrator", async () => {
    renderAt("/entities", data, { grants: payrollManager });

    await screen.findByRole("list", { name: "Legal Entities" });
    expect(
      screen.queryByRole("link", { name: "Add legal entity" }),
    ).not.toBeInTheDocument();
  });

  it("hide Edit, Archive, the Pay groups' actions, Add pay group and History on a Legal Entity from a User who isn't an Administrator", async () => {
    const { legalEntityId } = await drafted();
    renderAt(`/entities/${legalEntityId}`, data, { grants: payrollManager });

    const payGroups = await screen.findByRole("list", { name: "Pay groups" });
    expect(within(payGroups).getAllByRole("listitem")).toHaveLength(1);
    expect(
      screen.queryByRole("link", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Archive/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Actions for/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Add pay group" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Changes" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pay groups" })).toBeVisible();
  });

  it("leave an Administrator Edit, Archive, the Pay groups' actions, Add pay group and History on a Legal Entity", async () => {
    const { legalEntityId } = await drafted();
    renderAt(`/entities/${legalEntityId}`, data);

    await screen.findByRole("list", { name: "Pay groups" });
    expect(screen.getByRole("link", { name: "Edit" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Archive/ })).toBeVisible();
    expect(
      screen.getByRole("button", { name: /^Actions for/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add pay group" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Changes" })).toBeVisible();
  });

  it("hide Generate, Approve and Discard on a Pay group's Schedules from a User who isn't an Administrator", async () => {
    const { payGroupId } = await drafted();
    renderAt(`/schedules/${payGroupId}`, data, { grants: payrollManager });

    await screen.findByRole("table", { name: "Schedules" });
    expect(
      screen.queryByRole("link", { name: "Generate schedules" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Approve/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Discard/ }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["Generate", "generate"],
    ["Generations", "generations"],
  ])(
    "refuse a Payroll manager, or an Owner, %s of their own Account's Pay group, by its address",
    async (_, tab) => {
      const { payGroupId } = await drafted();
      renderAt(`/schedules/${payGroupId}/${tab}`, data, {
        grants: payrollManager,
      });

      expect(
        await screen.findByRole("heading", { name: "Not permitted" }),
      ).toBeInTheDocument();
    },
  );

  it("refuse a Payroll manager, or an Owner, generating, approving or discarding their own Account's Schedules", async () => {
    const { payGroupId } = await drafted();
    const before = await data.listGenerations(payGroupId);

    await expect(
      submit(
        generate,
        {},
        payrollManager,
        {},
        { payGroup: payGroupId, from: "2027-01-01", to: "2027-02-01" },
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    for (const intent of ["approve", "discard"]) {
      await expect(
        submit(approve, { payGroupId }, payrollManager, {}, { intent }),
      ).rejects.toMatchObject({ init: { status: 403 } });
    }
    expect(await data.listGenerations(payGroupId)).toEqual(before);
  });

  it("leave an Administrator Generate, Approve and Discard on a Pay group's Schedules", async () => {
    const { payGroupId } = await drafted();
    renderAt(`/schedules/${payGroupId}`, data);

    await screen.findByRole("table", { name: "Schedules" });
    expect(
      screen.getByRole("link", { name: "Generate schedules" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: /^Approve 2/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Discard 2/ })).toBeVisible();
  });

  it("leave an Administrator Approve on a Pay group's Generations", async () => {
    const { payGroupId, generationId } = await drafted();
    renderAt(`/schedules/${payGroupId}/generations/${generationId}`, data);

    await screen.findByRole("region", { name: "Result" });
    expect(
      screen.getByRole("button", { name: "Approve its 2 drafts…" }),
    ).toBeVisible();
  });
});
