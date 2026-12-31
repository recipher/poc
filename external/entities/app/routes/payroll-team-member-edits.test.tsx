import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { fireEvent, screen } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createEntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server";
import { ukPayrollTeam } from "../test/operations-teams";
import { recipherPayroll } from "../test/payroll-providers";
import {
  payrollManagerOf,
  teamMemberOf,
  twoPayrollTeams,
} from "../test/payroll-team-members";
import { renderAt } from "../test/render";
import { action as archiveLegalEntity } from "./legal-entity";
import {
  action as editLegalEntity,
  loader as editLoader,
} from "./legal-entity-edit";
import { action as changeDays } from "./legal-entity-holidays";
import { action as addLegalEntity } from "./legal-entity-new";
import { action as archivePayGroup } from "./legal-entity-pay-groups";
import { action as archiveCycle } from "./legal-entity-supplementary-cycles";
import { action as archiveMilestoneSet } from "./milestone-set";
import { action as editMilestoneSet } from "./milestone-set-edit";
import { action as addMilestoneSet } from "./milestone-set-new";
import { action as archiveTeam } from "./operations-team";
import { action as editTeam } from "./operations-team-edit";
import { action as changeMembers } from "./operations-team-members";
import { action as addTeam } from "./operations-team-new";
import {
  action as editPayGroup,
  loader as payGroupEditLoader,
} from "./pay-group-edit";
import {
  action as addPayGroup,
  loader as payGroupNewLoader,
} from "./pay-group-new";
import { action as archiveProvider } from "./payroll-provider";
import { action as editProvider } from "./payroll-provider-edit";
import { action as changeProviderDays } from "./payroll-provider-holidays";
import { action as changeProviderMembers } from "./payroll-provider-members";
import { action as addProvider } from "./payroll-provider-new";
import { action as changeBasis } from "./payroll-provider-overseas-basis";
import {
  action as editCycle,
  loader as cycleEditLoader,
} from "./supplementary-cycle-edit";
import {
  action as addCycle,
  loader as cycleNewLoader,
} from "./supplementary-cycle-new";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const mia = { id: "auth0|mia", name: "Mia", email: "mia@example.com" };
const data = createEntitiesData(db, mia, memoryPublisher());

function onToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
}
onToday();
const world = await twoPayrollTeams(db, owner, data, "LU");
const { own, internal, rival, adrift } = world;
beforeEach(onToday);
afterEach(() => {
  vi.useRealTimers();
});

const member = teamMemberOf(world.ours);

function call(
  route: (args: never) => unknown,
  params: Record<string, string>,
  {
    form,
    grants = member,
    stale,
  }: { form?: Record<string, string>; grants?: Grants; stale?: Grants } = {},
) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context, grants, { stale });
  const url = new URL("http://entities.poc.localhost/");
  return (route as (args: unknown) => Promise<unknown>)({
    request: new Request(
      url,
      form && { method: "POST", body: new URLSearchParams(form) },
    ),
    url,
    params,
    context,
  });
}

const refused = { init: { status: 403, statusText: "Not permitted" } };
const missing = { init: { status: 404 } };
const saved = expect.objectContaining({ status: 302 });

type Place = {
  id: string;
  payGroupId: string;
  cycleId?: string;
};

const editForm = (legalName: string) => ({
  legalName,
  country: "LU",
  payrollProviderId: own.payrollProviderId,
  registrationNumber: "",
});
const payGroupForm = (name: string) => ({
  payGroupName: name,
  frequency: "monthly",
  ruleKind: "last-day",
});

/** Every change to a Legal Entity that whoever manages it may make. */
const changes: [
  string,
  (args: never) => unknown,
  (place: Place) => Record<string, string>,
  (place: Place) => Record<string, string>,
][] = [
  [
    "edit it",
    editLegalEntity,
    ({ id }) => ({ id }),
    () => editForm("Renamed by Mia"),
  ],
  [
    "add a Closure",
    changeDays,
    ({ id }) => ({ id }),
    () => ({ intent: "add", day: "closure", date: "2026-12-24", name: "Eve" }),
  ],
  [
    "remove a Closure",
    changeDays,
    ({ id }) => ({ id }),
    () => ({ intent: "remove", day: "closure", date: "2026-12-24" }),
  ],
  [
    "archive a Supplementary cycle",
    archiveCycle,
    ({ id }) => ({ id }),
    ({ payGroupId, cycleId = own.cycleId }) => ({
      intent: "archive",
      payGroupId,
      cycleId,
    }),
  ],
  [
    "restore a Supplementary cycle",
    archiveCycle,
    ({ id }) => ({ id }),
    ({ payGroupId, cycleId = own.cycleId }) => ({
      intent: "restore",
      payGroupId,
      cycleId,
    }),
  ],
  [
    "archive it",
    archiveLegalEntity,
    ({ id }) => ({ id }),
    () => ({ intent: "archive" }),
  ],
  [
    "restore it",
    archiveLegalEntity,
    ({ id }) => ({ id }),
    () => ({ intent: "restore" }),
  ],
];

describe("a Payroll team member, changing what their team operates", () => {
  it.each(changes)("may %s", async (_, action, params, form) => {
    await expect(
      call(action, params(own), { form: form(own) }),
    ).resolves.toEqual(saved);
  });

  it("is the Author of each Change", async () => {
    const { changes } = await data.listChanges(own.id);
    expect(changes.map(({ by }) => by)).toEqual(
      changes.map(() => expect.objectContaining({ email: mia.email })),
    );
  });

  it("may add a Pay group, edit, archive and restore it", async () => {
    const { id } = internal;
    await expect(
      call(addPayGroup, { id }, { form: payGroupForm("Weekly paid") }),
    ).resolves.toEqual(saved);
    const { id: payGroupId } = (await data.listPayGroups(id)).find(
      ({ name }) => name === "Weekly paid",
    )!;
    await expect(
      call(
        editPayGroup,
        { id, payGroupId },
        { form: payGroupForm("Directors") },
      ),
    ).resolves.toEqual(saved);
    for (const intent of ["archive", "restore"]) {
      await expect(
        call(archivePayGroup, { id }, { form: { intent, payGroupId } }),
      ).resolves.toEqual(saved);
    }
    expect(await data.findPayGroup(id, payGroupId)).toMatchObject({
      name: "Directors",
      archived: false,
    });
  });

  it("may add and edit a Supplementary cycle", async () => {
    const { id, payGroupId } = own;
    const form = (name: string) => ({
      payGroupName: name,
      frequency: "monthly",
      ruleKind: "last-day",
      milestoneSetId: own.milestoneSetId,
    });
    expect(
      await call(addCycle, { id, payGroupId }, { form: form("Commission") }),
    ).toEqual(saved);
    const cycle = (await data.listSupplementaryCycles(id)).find(
      ({ name }) => name === "Commission",
    )!;
    expect(
      await call(
        editCycle,
        { id, payGroupId, cycleId: cycle.id },
        { form: form("Commissions") },
      ),
    ).toEqual(saved);
  });

  it("chooses from the Payroll providers and Milestone sets an Administrator is offered", async () => {
    for (const [loader, params] of [
      [payGroupNewLoader, { id: own.id }],
      [payGroupEditLoader, { id: own.id, payGroupId: own.payGroupId }],
      [cycleNewLoader, { id: own.id, payGroupId: own.payGroupId }],
      [
        cycleEditLoader,
        { id: own.id, payGroupId: own.payGroupId, cycleId: own.cycleId },
      ],
    ] as const) {
      expect(await call(loader, params)).toEqual(
        await call(loader, params, { grants: administratorGrants() }),
      );
    }
    const asMember = (await call(editLoader, { id: own.id })) as {
      payrollProviders: unknown[];
    };
    const asAdministrator = (await call(
      editLoader,
      { id: own.id },
      { grants: administratorGrants() },
    )) as { payrollProviders: unknown[] };
    expect(asMember.payrollProviders).toEqual(asAdministrator.payrollProviders);
  });
});

describe("which Operations team operates a Legal Entity", () => {
  it("is shown to a member, and not offered", async () => {
    renderAt(`/entities/${own.id}/edit`, data, { grants: member });

    const team = await screen.findByLabelText("Operations team");
    expect(team).toHaveAttribute("readonly");
    expect(team).toHaveValue((await data.findOperationsTeam(world.ours))!.name);
    expect(await call(editLoader, { id: own.id })).toMatchObject({
      operationsTeams: undefined,
    });
  });

  it("doesn't stop them saving the form", async () => {
    renderAt(`/entities/${own.id}/edit`, data, { grants: member });

    fireEvent.change(await screen.findByLabelText("Legal name"), {
      target: { value: "Saved from the form" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("heading", { name: "Saved from the form" }),
    ).toBeVisible();
    expect((await data.findLegalEntity(own.id))?.operationsTeam?.id).toBe(
      world.ours,
    );
  });

  it("is refused when another is posted, one of their own included, or none", async () => {
    for (const operationsTeamId of [world.theirs, ukPayrollTeam, ""]) {
      await expect(
        call(
          editLegalEntity,
          { id: own.id },
          {
            form: { ...editForm("Taken over"), operationsTeamId },
            grants: teamMemberOf(world.ours, world.theirs),
          },
        ),
      ).rejects.toMatchObject(refused);
    }
    expect(await data.findLegalEntity(own.id)).toMatchObject({
      legalName: "Saved from the form",
      operationsTeam: { id: world.ours },
    });
  });
});

it("doesn't name another team's Legal Entity that holds a registration number", async () => {
  const taken = {
    ...editForm("Our renamed"),
    registrationNumber: `R${rival.id}`,
  };
  expect(
    JSON.stringify(
      await call(editLegalEntity, { id: own.id }, { form: taken }),
    ),
  ).toContain(
    "Another legal entity already has this registration number in Luxembourg",
  );
});

describe("a Payroll team member, changing anything else", () => {
  it.each(changes)(
    "can't %s, of another team's or one with no team",
    async (_, action, params, form) => {
      for (const place of [rival, adrift]) {
        await expect(
          call(action, params(place), { form: form(place) }),
        ).rejects.toMatchObject(refused);
      }
    },
  );

  it.each(changes)(
    "can't %s once they've left the team, though FGA's reads lag",
    async (_, action, params, form) => {
      await expect(
        call(action, params(own), {
          form: form(own),
          grants: teamMemberOf(),
          stale: member,
        }),
      ).rejects.toMatchObject(refused);
    },
  );

  it.each(changes)(
    "can't %s, of one they only view as a Payroll manager",
    async (_, action, params, form) => {
      await expect(
        call(action, params(rival), {
          form: form(rival),
          grants: { ...member, ...payrollManagerOf(rival.accountId) },
        }),
      ).rejects.toMatchObject(refused);
    },
  );

  it("can't add or change another team's Pay group or Supplementary cycle, or open its form", async () => {
    const { id, payGroupId, cycleId } = rival;
    for (const [route, params] of [
      [addPayGroup, { id }],
      [editPayGroup, { id, payGroupId }],
      [archivePayGroup, { id }],
      [addCycle, { id, payGroupId }],
      [editCycle, { id, payGroupId, cycleId }],
    ] as const) {
      await expect(
        call(route, params, { form: payGroupForm("Theirs") }),
      ).rejects.toMatchObject(refused);
    }
    for (const [loader, params] of [
      [editLoader, { id }],
      [payGroupNewLoader, { id }],
      [payGroupEditLoader, { id, payGroupId }],
      [cycleNewLoader, { id, payGroupId }],
      [cycleEditLoader, { id, payGroupId, cycleId }],
    ] as const) {
      await expect(call(loader, params)).rejects.toMatchObject(refused);
    }
  });

  it("can't reach another team's Pay group or Supplementary cycle through their own Legal Entity", async () => {
    const { payGroupId, cycleId } = rival;
    const { id } = own;
    const cycle = {
      payGroupName: "Reached",
      frequency: "monthly",
      ruleKind: "last-day",
      milestoneSetId: own.milestoneSetId,
    };
    for (const [route, params, form] of [
      [editPayGroup, { id, payGroupId }, payGroupForm("Reached")],
      [archivePayGroup, { id }, { intent: "archive", payGroupId }],
      [addCycle, { id, payGroupId }, cycle],
      [editCycle, { id, payGroupId, cycleId }, cycle],
      [editCycle, { id, payGroupId: own.payGroupId, cycleId }, cycle],
      [archiveCycle, { id }, { intent: "archive", payGroupId, cycleId }],
      [
        archiveCycle,
        { id },
        { intent: "archive", payGroupId: own.payGroupId, cycleId },
      ],
    ] as const) {
      await expect(call(route, params, { form })).rejects.toMatchObject(
        missing,
      );
    }
  });

  it.each([
    ["add a Legal Entity", addLegalEntity, {}],
    ["add a Payroll provider", addProvider, {}],
    ["edit a Payroll provider", editProvider, { id: recipherPayroll }],
    ["archive a Payroll provider", archiveProvider, { id: recipherPayroll }],
    [
      "change a Payroll provider's members",
      changeProviderMembers,
      { id: recipherPayroll },
    ],
    [
      "change a Payroll provider's Closures",
      changeProviderDays,
      { id: recipherPayroll },
    ],
    [
      "change a Payroll provider's Overseas basis",
      changeBasis,
      { id: recipherPayroll },
    ],
    ["add a Milestone set", addMilestoneSet, {}],
    ["edit a Milestone set", editMilestoneSet, { id: own.milestoneSetId }],
    [
      "archive a Milestone set",
      archiveMilestoneSet,
      { id: own.milestoneSetId },
    ],
    ["add an Operations team", addTeam, {}],
    ["edit their own team", editTeam, { id: world.ours }],
    ["archive their own team", archiveTeam, { id: world.ours }],
    ["change their own team's members", changeMembers, { id: world.ours }],
  ] as const)("can't %s", async (_, action, params) => {
    await expect(
      call(action, params, { form: { intent: "archive" } }),
    ).rejects.toMatchObject(refused);
  });
});

describe("a Payroll team member's buttons", () => {
  it("are an Administrator's, on what their team operates", async () => {
    renderAt(`/entities/${own.id}`, data, { grants: member });

    expect(await screen.findByRole("link", { name: "Edit" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Archive/ })).toBeVisible();
    expect(
      await screen.findByRole("link", { name: "Add pay group" }),
    ).toBeVisible();
  });

  it("aren't there on one they only view", async () => {
    renderAt(`/entities/${rival.id}`, data, {
      grants: { ...member, ...payrollManagerOf(rival.accountId) },
    });

    await screen.findByRole("list", { name: "Pay groups" });
    for (const name of ["Edit", "Add pay group"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
    expect(
      screen.queryByRole("button", { name: /^Archive/ }),
    ).not.toBeInTheDocument();
  });
});
