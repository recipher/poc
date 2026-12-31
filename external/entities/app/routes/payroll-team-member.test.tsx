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
import {
  others,
  payrollManagerOf,
  teamMemberOf,
  twoPayrollTeams,
} from "../test/payroll-team-members";
import { renderAt } from "../test/render";
import { loader as legalEntities } from "./legal-entities";
import { loader as legalEntity } from "./legal-entity";
import { loader as legalEntityChanges } from "./legal-entity-changes";
import { loader as holidays } from "./legal-entity-holidays";
import { loader as payGroups } from "./legal-entity-pay-groups";
import { loader as supplementaryCycles } from "./legal-entity-supplementary-cycles";
import { loader as workers } from "./legal-entity-workers";
import { loader as schedules } from "./schedules";
import { loader as payGroup } from "./schedules-pay-group";
import { loader as payGroupChanges } from "./schedules-pay-group-changes";
import { loader as payGroupGenerations } from "./schedules-pay-group-generations";
import { loader as payGroupSchedules } from "./schedules-pay-group-schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|mia", name: "Mia", email: "mia@example.com" },
  memoryPublisher(),
);

function onToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
}
onToday();
const world = await twoPayrollTeams(db, owner, data, "LU");
const { own, internal, archived, rival, adrift } = world;
beforeEach(onToday);
afterEach(async () => {
  vi.useRealTimers();
  await world.giveTo(own.id, world.ours);
});

const member = teamMemberOf(world.ours);

async function ask(
  route: (args: never) => unknown,
  params: Record<string, string>,
  {
    grants = member,
    stale,
    search = "",
  }: { grants?: Grants; stale?: Grants; search?: string } = {},
) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context, grants, { stale });
  const url = new URL(`http://entities.poc.localhost/${search}`);
  return (route as (args: unknown) => Promise<unknown>)({
    request: new Request(url),
    url,
    params,
    context,
  });
}

const refused = { init: { status: 403, statusText: "Not permitted" } };

const linksOf = async (label: string) =>
  within(await screen.findByRole("navigation", { name: label }))
    .getAllByRole("link")
    .map((link) => link.textContent);

const namesListed = async (grants: Grants, search = "") =>
  (
    (await ask(legalEntities, {}, { grants, search })) as {
      legalEntities: { legalName: string }[];
    }
  ).legalEntities.map(({ legalName }) => legalName);

const legalEntityTabs = [
  ["its page", legalEntity],
  ["its Pay groups", payGroups],
  ["its Supplementary cycles", supplementaryCycles],
  ["its Workers", workers],
  ["its Holidays", holidays],
  ["its Changes", legalEntityChanges],
] as const;

const payGroupTabs = [
  ["its Pay group's page", payGroup],
  ["its Schedules", payGroupSchedules],
  ["its Generations", payGroupGenerations],
  ["its Schedules' Changes", payGroupChanges],
] as const;

describe("a Payroll team member, in the lists", () => {
  it("sees only the Legal Entities their team operates, an Internal one included", async () => {
    expect(await namesListed(member)).toEqual([
      own.legalName,
      internal.legalName,
    ]);
    expect(await namesListed(member, "?archived=true")).toEqual([
      archived.legalName,
    ]);
  });

  it("sees those of every team they're in, and none of a team they aren't", async () => {
    expect(
      await namesListed(teamMemberOf(world.ours, world.theirs)),
    ).toHaveLength(3);
    expect(await namesListed(teamMemberOf())).toEqual([]);
  });

  it("finds no other by searching its legal name or registration number", async () => {
    for (const query of [
      rival.legalName,
      `R${rival.id}`,
      adrift.legalName,
      `R${adrift.id}`,
    ]) {
      expect(
        await namesListed(member, `?q=${encodeURIComponent(query)}`),
      ).toEqual([]);
    }
    expect(
      await namesListed(member, `?q=${encodeURIComponent(`R${own.id}`)}`),
    ).toEqual([own.legalName]);
  });

  it("filters by Internal, and by the Accounts of what their team operates alone", async () => {
    const list = (await ask(legalEntities, {})) as {
      internal: boolean;
      accounts: { id: string }[];
    };
    expect(list.internal).toBe(true);
    expect(list.accounts.map(({ id }) => id)).toEqual([own.accountId]);

    expect(await namesListed(member, "?belongs-to=internal")).toEqual([
      internal.legalName,
    ]);
    expect(await namesListed(member, `?belongs-to=${own.accountId}`)).toEqual([
      own.legalName,
    ]);
    await expect(
      ask(legalEntities, {}, { search: `?belongs-to=${rival.accountId}` }),
    ).rejects.toMatchObject({ status: 302 });
  });

  it("sees every Pay group of theirs among the Schedules, with how many Drafts each has", async () => {
    expect(await ask(schedules, {})).toMatchObject({
      legalEntities: [
        {
          id: own.id,
          payGroups: [{ id: own.payGroupId, liveTo: "2026-12-31", drafts: 2 }],
        },
        { id: internal.id, payGroups: [{ id: internal.payGroupId }] },
      ],
    });
  });

  it("is sent nothing of another team's, or of one with no team", async () => {
    for (const list of [legalEntities, schedules]) {
      const sent = JSON.stringify(await ask(list, {}));
      expect(sent).not.toMatch(others);
      for (const id of [rival.id, rival.accountId, adrift.id, world.theirs]) {
        expect(sent).not.toContain(id);
      }
    }
  });

  it("has no Milestones, Payroll Providers or Operations Teams, and nothing to add", async () => {
    renderAt("/entities", data, { grants: member });

    expect(await linksOf("Sections")).toEqual(["Legal Entities", "Schedules"]);
    expect(
      screen.queryByRole("link", { name: "Add Legal Entity" }),
    ).not.toBeInTheDocument();
  });
});

describe("a Payroll team member, on a Legal Entity", () => {
  it("sees all of one their team operates, with every tab", async () => {
    renderAt(`/entities/${own.id}`, data, { grants: member });

    expect(await linksOf("Legal Entity")).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
      "Changes",
    ]);
  });

  it("isn't linked to what only others may open", async () => {
    renderAt(`/entities/${own.id}`, data, { grants: member });

    await linksOf("Legal Entity");
    for (const label of ["Belongs to", "Payroll provider", "Operations team"]) {
      const value = screen.getByText(label, {
        selector: "dt",
      }).nextElementSibling!;
      expect(value).not.toBeEmptyDOMElement();
      expect(within(value as HTMLElement).queryByRole("link")).toBeNull();
    }
  });

  it("sees every Worker it pays, whoever they work for, without links to the Worker App", async () => {
    expect(await ask(workers, { id: own.id })).toMatchObject({
      workers: [{ id: own.worker, name: "Our Worker", linked: false }],
    });
    expect(
      await ask(
        workers,
        { id: own.id },
        {
          grants: {
            ...member,
            [`account:${own.accountId}`]: ["can_view", "can_view_workers"],
          },
        },
      ),
    ).toMatchObject({ workers: [{ id: own.worker, linked: true }] });
  });

  it("names only the Accounts, Payroll providers and teams its Changes do", async () => {
    const changes = await ask(legalEntityChanges, { id: own.id });
    expect(changes).toMatchObject({ changes: expect.any(Array) });
    const sent = JSON.stringify(changes);
    expect(sent).not.toMatch(others);
    for (const id of [rival.accountId, world.theirs]) {
      expect(sent).not.toContain(id);
    }
  });

  it.each(legalEntityTabs)("sees %s of an Archived one too", async (_, tab) => {
    await expect(ask(tab, { id: archived.id })).resolves.toBeDefined();
  });

  it.each(legalEntityTabs)(
    "is Not permitted %s, of another team's or one with no team",
    async (_, tab) => {
      for (const { id } of [rival, adrift]) {
        await expect(ask(tab, { id })).rejects.toMatchObject(refused);
      }
    },
  );
});

describe("a Payroll team member, on a Pay group's Schedules", () => {
  it("sees its Drafts, Generations and Changes, and is linked to Track", async () => {
    renderAt(`/schedules/${own.payGroupId}`, data, { grants: member });

    expect(await linksOf("Pay group")).toEqual([
      "Schedules",
      "Generations",
      "Changes",
    ]);
    const { entries } = (await ask(payGroupSchedules, {
      payGroupId: own.payGroupId,
    })) as { entries: { draft?: { id: string } }[] };
    expect(entries.flatMap(({ draft }) => (draft ? [draft.id] : []))).toEqual(
      expect.arrayContaining([own.draft, own.offCycleDraft]),
    );
    expect(
      await ask(payGroupGenerations, { payGroupId: own.payGroupId }),
    ).toMatchObject({ generations: [expect.anything(), expect.anything()] });
  });

  it.each(payGroupTabs)(
    "is Not permitted %s, of another team's or one with no team",
    async (_, tab) => {
      for (const { payGroupId } of [rival, adrift]) {
        await expect(ask(tab, { payGroupId })).rejects.toMatchObject(refused);
      }
    },
  );
});

describe("a Legal Entity given to another team", () => {
  it("is the new team's members' at once, with its past Schedules, and no longer the old one's", async () => {
    await world.giveTo(own.id, world.theirs);
    const theirs = { grants: teamMemberOf(world.theirs) };

    expect(await namesListed(member)).toEqual([internal.legalName]);
    expect(await namesListed(theirs.grants)).toContain(own.legalName);
    for (const [, tab] of legalEntityTabs) {
      await expect(ask(tab, { id: own.id })).rejects.toMatchObject(refused);
      await expect(ask(tab, { id: own.id }, theirs)).resolves.toBeDefined();
    }
    const { payGroupId } = own;
    for (const [, tab] of payGroupTabs) {
      await expect(ask(tab, { payGroupId })).rejects.toMatchObject(refused);
      await expect(ask(tab, { payGroupId }, theirs)).resolves.toBeDefined();
    }
  });
});

describe("a Payroll team member who is a Payroll manager too", () => {
  const both = { ...member, ...payrollManagerOf(rival.accountId) };

  it("sees what either role allows", async () => {
    expect(await namesListed(both)).toEqual([
      own.legalName,
      internal.legalName,
      rival.legalName,
    ]);
    await expect(
      ask(legalEntity, { id: rival.id }, { grants: both }),
    ).resolves.toMatchObject({ administrator: false, manages: false });
  });

  it.each([
    ["its Changes", legalEntityChanges, { id: rival.id }],
    ["its Generations", payGroupGenerations, { payGroupId: rival.payGroupId }],
    [
      "its Schedules' Changes",
      payGroupChanges,
      { payGroupId: rival.payGroupId },
    ],
  ] as const)(
    "is still Not permitted %s, of one another team operates",
    async (_, tab, params) => {
      await expect(ask(tab, params, { grants: both })).rejects.toMatchObject(
        refused,
      );
    },
  );
});

it.each([
  ["Add Legal Entity", "/entities/new"],
  ["the Payroll Providers", "/providers"],
  ["Add Payroll provider", "/providers/new"],
  [
    "the Payroll provider of their Legal Entity",
    `/providers/${own.payrollProviderId}`,
  ],
  ["the Milestones", "/milestones"],
  ["a Milestone set", `/milestones/${own.milestoneSetId}`],
  ["the Operations teams", "/teams"],
  ["their own team", `/teams/${world.ours}`],
  ["their own team's Members", `/teams/${world.ours}/members`],
])("a Payroll team member is Not permitted %s", async (_, url) => {
  renderAt(url, data, { grants: member });

  expect(
    await screen.findByRole("heading", { name: "Not permitted" }),
  ).toBeInTheDocument();
});
