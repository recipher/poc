import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { screen } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { runBulkGeneration } from "../data/bulk-generation-run.server";
import {
  createEntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server";
import { regularCycleOf } from "../lib/schedules/schedule-keys";
import {
  others,
  payrollManagerOf,
  teamMemberOf,
  twoPayrollTeams,
} from "../test/payroll-team-members";
import { renderAt } from "../test/render";
import {
  action as generateRest,
  loader as bulkGeneration,
} from "./schedules-bulk-generation";
import { loader as bulkGenerations } from "./schedules-bulk-generations";
import {
  action as generate,
  loader as generateForm,
} from "./schedules-generate";
import { loader as generateRedirect } from "./schedules-generate-redirect";
import {
  action as changeOffCycle,
  loader as offCycleForm,
} from "./schedules-off-cycle";
import { action as review } from "./schedules-pay-group-schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const mia = { id: "auth0|mia", name: "Mia", email: "mia@example.com" };
const ada = { id: "auth0|ada", name: "Ada", email: "ada@example.com" };
const asMia = createEntitiesData(db, mia, memoryPublisher());
const asAda = createEntitiesData(db, ada, memoryPublisher());

function onToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
}
onToday();
// Set up by Ada, so that every Draft is someone else's to Mia.
const world = await twoPayrollTeams(db, owner, asAda, "LU");
const { own, internal, rival, adrift } = world;
beforeEach(onToday);
afterEach(async () => {
  vi.useRealTimers();
  await world.giveTo(own.id, world.ours);
  await owner
    .updateTable("bulkGenerations")
    .set({ state: "stopped", endedAt: new Date() })
    .where("state", "=", "running")
    .execute();
});

const member = teamMemberOf(world.ours);
const theirMember = teamMemberOf(world.theirs);
const both = { ...member, ...payrollManagerOf(rival.accountId) };

function call(
  route: (args: never) => unknown,
  params: Record<string, string>,
  {
    form,
    grants = member,
    stale,
    search = "",
    data = asMia,
  }: {
    form?: Record<string, string>;
    grants?: Grants;
    stale?: Grants;
    search?: string;
    data?: typeof asMia;
  } = {},
) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context, grants, { stale });
  const url = new URL(`http://entities.poc.localhost/${search}`);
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
const saved = expect.objectContaining({ status: 302 });
const months = { from: "2026-12-01", to: "2027-02-01" };

const generateFor = (payGroupId: string) => ({
  payGroup: payGroupId,
  cycle: "regular",
  from: "2027-02-01",
  to: "2027-02-01",
});

const draftsOf = async (payGroupId: string) =>
  (await asMia.listCycleSchedules(regularCycleOf(payGroupId))).flatMap(
    ({ draft }) => (draft ? [draft.id] : []),
  );

describe("the generate form, for a Payroll team member", () => {
  it("offers only the open Legal Entities their team operates", async () => {
    const form = (await call(generateForm, {})) as {
      legalEntities: { id: string }[];
    };
    expect(form.legalEntities.map(({ id }) => id)).toEqual([
      own.id,
      internal.id,
    ]);
    expect(JSON.stringify(form)).not.toMatch(others);
  });

  it("chooses nothing of another team's, even one they view", async () => {
    for (const search of [
      `?payGroup=${rival.payGroupId}`,
      `?payGroup=${rival.payGroupId}&cycle=all`,
      `?legalEntity=${rival.id}&payGroup=all`,
    ]) {
      const form = await call(generateForm, {}, { search, grants: both });
      expect(form).toMatchObject({ chosen: null, bulk: null });
      expect(JSON.stringify(form)).not.toMatch(others);
    }
  });

  it("counts only what they'd generate for", async () => {
    const search = `?legalEntity=all&from=${months.from}&to=${months.to}`;
    expect(await call(generateForm, {}, { search })).toMatchObject({
      // Two Regular cycles and a Supplementary one.
      bulk: { size: { cycles: 3, payGroups: 2 } },
    });
  });

  it("is offered to them in the Schedules Section, with their Bulk generations", async () => {
    renderAt("/schedules", asMia, { grants: member });

    expect(
      await screen.findByRole("link", { name: "Generate Schedules" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Recent Bulk generations" }),
    ).toBeVisible();
  });

  it.each(["account", "hr", "finance", "onboarding"] as const)(
    "isn't for a member of a team of the Team kind %s, whom FGA answers the same for",
    async (kind) => {
      const added = await asAda.addOperationsTeam({
        name: `The ${kind} team`,
        kind,
        country: "GB",
        region: null,
      });
      const grants = teamMemberOf(added.ok ? added.value.id : "");
      for (const loader of [generateForm, bulkGenerations]) {
        await expect(call(loader, {}, { grants })).rejects.toMatchObject(
          refused,
        );
      }

      renderAt("/schedules", asMia, { grants });
      expect(
        await screen.findByRole("link", { name: "Schedules" }),
      ).toBeVisible();
      expect(
        screen.queryByRole("link", { name: "Generate Schedules" }),
      ).toBeNull();
      expect(
        screen.queryByRole("link", { name: "Recent Bulk generations" }),
      ).toBeNull();
    },
  );

  it("isn't for a Payroll manager, or a member of no team", async () => {
    for (const grants of [
      { "app:entities": ["can_view"], ...payrollManagerOf(own.accountId) },
      teamMemberOf(),
    ]) {
      for (const loader of [generateForm, bulkGenerations]) {
        await expect(call(loader, {}, { grants })).rejects.toMatchObject(
          refused,
        );
      }
    }
  });
});

describe("a Payroll team member, on a Schedule of their team's", () => {
  it("generates, approves and discards, whoever made the Draft, as its Author", async () => {
    const { payGroupId } = own;
    // Ada's.
    await expect(
      call(
        review,
        { payGroupId },
        { form: { intent: "approve", draft: own.draft } },
      ),
    ).resolves.toEqual(saved);
    // Mia both generates and approves this one.
    await expect(
      call(generate, {}, { form: generateFor(payGroupId) }),
    ).resolves.toEqual(saved);
    const [february] = await draftsOf(payGroupId);
    await expect(
      call(
        review,
        { payGroupId },
        { form: { intent: "approve", draft: february! } },
      ),
    ).resolves.toEqual(saved);
    await expect(
      call(
        review,
        { payGroupId },
        { form: { intent: "discard", draft: own.offCycleDraft } },
      ),
    ).resolves.toEqual(saved);

    const { changes } = await asMia.listScheduleChanges(payGroupId);
    expect(changes.slice(0, 3).map(({ by }) => by)).toEqual(
      [1, 2, 3].map(() => expect.objectContaining({ email: mia.email })),
    );
  });

  it("adds, changes, archives and restores an Off-cycle", async () => {
    const { payGroupId } = own;
    const fields = { name: "Settlement", payDate: "2027-01-20" };
    await expect(
      call(changeOffCycle, { payGroupId }, { form: fields }),
    ).resolves.toEqual(saved);
    const { id: offCycleId } = (
      await asMia.listPayGroupOffCycles(payGroupId)
    ).find(({ name }) => name === "Settlement")!;
    for (const form of [
      { ...fields, intent: "edit", offCycleId, name: "Settlements" },
      { intent: "generate", offCycleId },
      { intent: "archive", offCycleId },
      { intent: "restore", offCycleId },
    ]) {
      await expect(
        call(changeOffCycle, { payGroupId }, { form }),
      ).resolves.toEqual(saved);
    }
  });
});

describe("a Payroll team member, on another team's Schedule", () => {
  type Place = { id: string; payGroupId: string };
  const writes: [
    string,
    (args: never) => unknown,
    (place: Place) => Record<string, string>,
    (place: Place) => Record<string, string>,
  ][] = [
    [
      "approve",
      review,
      ({ payGroupId }) => ({ payGroupId }),
      () => ({ intent: "approve", draft: rival.draft }),
    ],
    [
      "discard",
      review,
      ({ payGroupId }) => ({ payGroupId }),
      () => ({ intent: "discard", draft: rival.draft }),
    ],
    [
      "generate",
      generate,
      () => ({}),
      ({ payGroupId }) => generateFor(payGroupId),
    ],
    [
      "generate all of a Pay group",
      generate,
      () => ({}),
      ({ payGroupId }) => ({ payGroup: payGroupId, cycle: "all", ...months }),
    ],
    [
      "generate all of a Legal Entity",
      generate,
      () => ({}),
      ({ id }) => ({ legalEntity: id, payGroup: "all", ...months }),
    ],
    [
      "add an Off-cycle",
      changeOffCycle,
      ({ payGroupId }) => ({ payGroupId }),
      () => ({ name: "Reached", payDate: "2027-01-20" }),
    ],
    [
      "archive an Off-cycle",
      changeOffCycle,
      ({ payGroupId }) => ({ payGroupId }),
      () => ({ intent: "archive", offCycleId: rival.offCycleId }),
    ],
  ];

  it.each(writes)("can't %s", async (_, action, params, form) => {
    for (const place of [rival, adrift]) {
      for (const grants of [member, both]) {
        await expect(
          call(action, params(place), { form: form(place), grants }),
        ).rejects.toMatchObject(refused);
      }
    }
    expect(await draftsOf(rival.payGroupId)).toEqual([rival.draft]);
  });

  it.each(writes)(
    "can't %s on their own once they've left the team, though FGA's reads lag",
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

  it("opens neither its Off-cycle form nor its old Generate address", async () => {
    const { payGroupId } = rival;
    for (const loader of [offCycleForm, generateRedirect]) {
      await expect(
        call(loader, { payGroupId }, { grants: both }),
      ).rejects.toMatchObject(refused);
    }
  });

  it("can't reach its Draft, Cycle or Off-cycle through their own Pay group", async () => {
    const { payGroupId } = own;
    for (const intent of ["approve", "discard"]) {
      const done = await call(
        review,
        { payGroupId },
        { form: { intent, draft: rival.draft } },
      ).catch((error: unknown) => error);
      expect(done).not.toEqual(saved);
    }
    const generated = await call(
      generate,
      {},
      { form: { ...generateFor(payGroupId), cycle: rival.cycleId } },
    ).catch((error: unknown) => error);
    expect(generated).toMatchObject({ init: { status: 404 } });
    for (const intent of ["edit", "generate", "archive", "restore"]) {
      expect(
        await call(
          changeOffCycle,
          { payGroupId },
          {
            form: {
              intent,
              offCycleId: rival.offCycleId,
              name: "Reached",
              payDate: "2027-01-20",
            },
          },
        ),
      ).toMatchObject({ init: { status: 400 } });
    }
    expect(await draftsOf(rival.payGroupId)).toEqual([rival.draft]);
    expect(await asMia.listPayGroupOffCycles(rival.payGroupId)).toMatchObject([
      { name: "Rival one-off", archived: false },
    ]);
  });
});

describe("a Bulk generation, by a Payroll team member", () => {
  const wide = { legalEntity: "all", ...months };

  async function started(
    options: Parameters<typeof call>[2] = {},
  ): Promise<string> {
    const response = (await call(
      generate,
      {},
      { form: wide, ...options },
    )) as Response;
    expect(response).toEqual(saved);
    return /\/([0-9A-Z]{26})(\?|$)/.exec(
      response.headers.get("location")!,
    )![1]!;
  }

  const covers = async (id: string) => [
    ...new Set(
      (await asAda.listBulkGenerationCycles(id, "all")).map(
        ({ legalEntity }) => legalEntity.id,
      ),
    ),
  ];

  async function stop(id: string) {
    await owner
      .updateTable("bulkGenerations")
      .set({ state: "stopped", endedAt: new Date() })
      .where("id", "=", id)
      .execute();
  }

  it("covers only the Legal Entities their team operates, for All legal entities", async () => {
    expect(await covers(await started())).toEqual([own.id, internal.id]);
  });

  it("covers one Legal Entity or Pay group of theirs", async () => {
    const one = await started({
      form: { legalEntity: own.id, payGroup: "all", ...months },
    });
    expect(await covers(one)).toEqual([own.id]);
    await stop(one);
    const group = await started({
      form: { payGroup: internal.payGroupId, cycle: "all", ...months },
    });
    expect(await covers(group)).toEqual([internal.id]);
  });

  it("covers nothing of a team they've left, though FGA's reads lag", async () => {
    expect(
      await covers(
        await started({
          grants: member,
          stale: teamMemberOf(world.ours, world.theirs),
        }),
      ),
    ).toEqual([own.id, internal.id]);
    await expect(
      call(generate, {}, { form: wide, grants: teamMemberOf(), stale: member }),
    ).rejects.toMatchObject(refused);
  });

  it("is listed and opened for whoever started it, and for an Administrator", async () => {
    const mine = await started();
    const theirs = await started({ grants: theirMember, data: asAda });
    const listed = async (options: Parameters<typeof call>[2]) =>
      (
        (await call(bulkGenerations, {}, options)) as {
          bulkGenerations: { id: string }[];
        }
      ).bulkGenerations.map(({ id }) => id);

    expect(await listed({})).toContain(mine);
    expect(await listed({})).not.toContain(theirs);
    expect(await listed({ grants: administratorGrants() })).toEqual(
      expect.arrayContaining([mine, theirs]),
    );
    await expect(
      call(bulkGeneration, { bulkGenerationId: mine }),
    ).resolves.toBeDefined();
    await expect(
      call(bulkGeneration, { bulkGenerationId: theirs }),
    ).rejects.toMatchObject(refused);
    await expect(
      call(generateRest, { bulkGenerationId: theirs }, { form: {} }),
    ).rejects.toMatchObject(refused);
    await expect(
      call(
        bulkGeneration,
        { bulkGenerationId: theirs },
        { grants: administratorGrants() },
      ),
    ).resolves.toBeDefined();
  });

  it("leaves out the results of a Legal Entity they no longer manage", async () => {
    const id = await started();
    await runBulkGeneration(db, { id, launch: 1 });
    const results = async (options?: Parameters<typeof call>[2]) =>
      JSON.stringify(
        await call(bulkGeneration, { bulkGenerationId: id }, options),
      );
    expect(await results()).toContain(own.payGroupId);

    await world.giveTo(own.id, world.theirs);
    expect(await results()).not.toContain(own.payGroupId);
    expect(await results()).toContain(internal.payGroupId);
    expect(await results({ grants: administratorGrants() })).toContain(
      own.payGroupId,
    );
  });

  it("still generates for one given to another team while it runs", async () => {
    const id = await started();
    await world.giveTo(own.id, world.theirs);
    await runBulkGeneration(db, { id, launch: 1 });

    const cycles = await asAda.listBulkGenerationCycles(id, "all");
    expect(cycles.map(({ outcome }) => outcome)).toEqual(
      cycles.map(() => "generated"),
    );
  });

  it("skips one they no longer manage when they generate the rest", async () => {
    const id = await started();
    await stop(id);
    await world.giveTo(own.id, world.theirs);

    expect(
      await call(generateRest, { bulkGenerationId: id }, { form: {} }),
    ).toEqual(saved);
    await runBulkGeneration(db, { id, launch: 2 });

    const cycles = await asAda.listBulkGenerationCycles(id, "all");
    expect(
      cycles.map(({ legalEntity, outcome }) => [legalEntity.id, outcome]),
    ).toEqual([
      [own.id, "skipped"],
      [own.id, "skipped"],
      [internal.id, "generated"],
    ]);
    expect(await asAda.findBulkGeneration(id)).toMatchObject({
      state: "finished",
    });
  });
});
