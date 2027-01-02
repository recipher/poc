import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { runBulkGeneration } from "../data/bulk-generation-run.server";
import {
  createEntitiesData,
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import { regularCycleOf } from "../lib/schedules/schedule-keys";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
import { action } from "./schedules-bulk-generation";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
await holdCountryYears(owner, "EE", { 2026: {}, 2027: {}, 2028: {} });
await holdCountryYears(owner, "LV", { 2026: {}, 2027: {} });

let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Has its latest launch have been cut off. */
const cutOff = (id: string) =>
  owner
    .updateTable("bulkGenerations")
    .set({ launchedAt: new Date("2026-01-01T00:00:00Z") })
    .where("id", "=", id)
    .execute();

/** Entities' data as a User of its own. */
const asUser = (name: string) =>
  createEntitiesData(
    db,
    { id: `auth0|${newId()}`, name, email: `${name}@example.com` },
    memoryPublisher(),
  );

const generateTheRest = { name: "Generate the rest" };

/** A Bulk generation of a Pay group's Regular cycle and one Supplementary. */
async function started() {
  const data = asUser("Alice");
  const added = await addSchedulablePayGroup(owner, data, "EE");
  const { cycleId } = await addSupplementaryCycle(owner, data, added, {
    name: "Quarterly bonus",
  });
  const result = await data.startBulkGeneration(
    {
      kind: "pay-group",
      payGroupId: added.payGroupId,
    },
    "all",
  );
  if (!result.ok) throw new Error(result.failure);
  const { id } = result.value;
  return {
    data,
    id,
    cycleId,
    ...added,
    run: () => runBulkGeneration(db, { id, launch: 1 }),
    path: `/schedules/bulk-generations/${id}`,
  };
}

/** Submits Generate the rest without the page, which may not offer it. */
const submitRest = async (id: string, data: EntitiesData) => {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  withFga(context);
  const url = new URL(`http://localhost/schedules/bulk-generations/${id}`);
  return action({
    request: new Request(url, { method: "POST" }),
    url,
    params: { bulkGenerationId: id },
    context,
  } as never);
};

/**
 * One run over a Regular cycle with a Live Schedule and a Draft that still
 * match, an annual one whose second Pay period runs past the Holidays held,
 * and one Archived once it had started.
 */
async function ranWithProblems() {
  const data = createEntitiesData(
    db,
    { id: `auth0|${newId()}`, name: "Alice", email: "alice@example.com" },
    memoryPublisher(),
  );
  const added = await addSchedulablePayGroup(owner, data, "LV");
  const { payGroupId } = added;
  await data.generateSchedules(regularCycleOf(payGroupId), {
    from: "2026-12-01",
    to: "2027-01-01",
  });
  const [december] = await data.listSchedules(payGroupId);
  const approved = await data.approveSchedules(payGroupId, [
    december!.draft!.id,
  ]);
  if (!approved.ok) throw new Error(approved.failure);
  await addSupplementaryCycle(owner, data, added, {
    name: "Annual bonus",
    frequency: "annually",
    periodStart: "2026-07-01",
  });
  const quarterly = await addSupplementaryCycle(owner, data, added, {
    name: "Quarterly bonus",
  });
  const result = await data.startBulkGeneration(
    {
      kind: "pay-group",
      payGroupId,
    },
    "all",
  );
  if (!result.ok) throw new Error(result.failure);
  await owner
    .updateTable("supplementaryCycles")
    .set({ archived: true })
    .where("id", "=", quarterly.cycleId)
    .execute();
  const { id } = result.value;
  await runBulkGeneration(db, { id, launch: 1 });
  return { data, path: `/schedules/bulk-generations/${id}` };
}

/** The Cycles under a heading of the page, in order. */
const itemsOf = (shown: HTMLElement, name: string) =>
  [...within(shown).getByRole("list", { name }).children] as HTMLElement[];

const page = async () =>
  within(
    await screen.findByRole("region", { name: "Selected Pay group" }),
  ).findByRole("article", { name: "Bulk generation" });

describe("/schedules/bulk-generations/:id", () => {
  it("shows what a running one covers, its months, who started it, and how far it has got", async () => {
    const { data, path } = await started();
    renderAt(path, data);

    const shown = await page();
    expect(shown).toHaveTextContent(/Every Cycle of Monthly · Payroll \w+ Ltd/);
    expect(shown).toHaveTextContent("Dec 2026 – Dec 2027");
    expect(shown).toHaveTextContent(/Started by\s*Alice, \d/);
    expect(
      within(shown).getByRole("progressbar", { name: "Cycles done" }),
    ).toHaveAttribute("aria-valuenow", "0");
    expect(shown).toHaveTextContent("0 of 2 Cycles");
    expect(within(shown).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "running",
    );
    expect(
      within(shown).queryByRole("region", { name: "Totals" }),
    ).not.toBeInTheDocument();
  });

  it("refreshes itself about every 2 s until it ends, then shows its totals, reloading nothing else", async () => {
    const { data, path, run } = await started();
    const searched = vi.spyOn(data, "searchSchedules");
    const read = vi.spyOn(data, "findBulkGeneration");
    renderAt(path, data);
    expect(await page()).toHaveTextContent("0 of 2 Cycles");

    await run();
    await vi.advanceTimersByTimeAsync(2000);

    const totals = await within(await page()).findByRole("region", {
      name: "Totals",
    });
    expect(totals).toHaveTextContent("Drafts made18");
    expect(await page()).toHaveTextContent("Finished");
    expect(within(await page()).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "finished",
    );
    expect(searched).toHaveBeenCalledOnce();

    const reads = read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read).toHaveBeenCalledTimes(reads);
  });

  it("holds off while the tab is hidden", async () => {
    const { data, path, run } = await started();
    renderAt(path, data);
    await page();
    await run();

    visibility = "hidden";
    await vi.advanceTimersByTimeAsync(4000);
    expect(await page()).toHaveTextContent("0 of 2 Cycles");

    visibility = "visible";
    await vi.advanceTimersByTimeAsync(2000);
    await waitFor(async () =>
      expect(await page()).toHaveTextContent("Finished"),
    );
  });

  it("counts the Drafts it made and kept, and the Pay periods it left unchanged and skipped", async () => {
    const { data, path } = await ranWithProblems();
    renderAt(path, data);

    const totals = within(await page()).getByRole("region", { name: "Totals" });
    expect(
      within(totals)
        .getAllByRole("term")
        .map((term) => [
          term.textContent,
          term.nextElementSibling!.textContent,
        ]),
    ).toEqual([
      ["Drafts made", "12"],
      ["Drafts kept", "1"],
      ["Live unchanged", "1"],
      ["Pay periods skipped", "1"],
    ]);
  });

  it("puts refused Cycles and those with skipped Pay periods first, with why, then the rest", async () => {
    const { data, path } = await ranWithProblems();
    renderAt(path, data);

    const shown = await page();
    expect(
      within(shown)
        .getAllByRole("heading", { level: 3 })
        .map(({ textContent }) => textContent),
    ).toEqual(["2 Cycles need attention", "Other Cycles"]);
    const [annual, quarterly] = itemsOf(shown, "2 Cycles need attention");
    expect(annual).toHaveTextContent(/Annual bonus.*1 Draft made, 1 skipped/);
    expect(
      within(annual!)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual(["Jul 2027 – Jun 2028 · LV 2028"]);
    const missing = within(shown).getByText(
      "Entities doesn’t hold the Holidays for LV 2028 · 1 Cycle",
    );
    expect(
      missing.compareDocumentPosition(
        within(shown).getByRole("heading", { name: "2 Cycles need attention" }),
      ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(quarterly).toHaveTextContent(
      /Quarterly bonus.*This Cycle has been Archived, so its Schedules can’t be generated\.$/,
    );
    expect(
      itemsOf(shown, "Other Cycles").map(({ textContent }) => textContent),
    ).toEqual([
      expect.stringMatching(/Regular.*11 Drafts made, 1 kept, 1 unchanged$/),
    ]);
  });

  it("names each result's Legal Entity, Pay group and Cycle, and opens the Pay group's Schedules, keeping the list's search", async () => {
    const { data, path, run, payGroupId } = await started();
    await run();
    renderAt(`${path}?q=payroll`, data);

    const [regular, bonus] = itemsOf(await page(), "Cycles");
    expect(await page()).not.toHaveTextContent("Entities doesn’t hold");
    expect(regular).toHaveTextContent(/^Payroll \w+ Ltd · MonthlyRegular/);
    expect(bonus).toHaveTextContent(
      /^Payroll \w+ Ltd · MonthlyQuarterly bonus/,
    );
    const link = within(bonus!).getByRole("link", {
      name: /^Payroll \w+ Ltd · Monthly$/,
    });
    expect(link).toHaveAttribute("href", `/schedules/${payGroupId}?q=payroll`);
    fireEvent.click(link);
    expect(
      await screen.findByRole("table", { name: "Schedules" }),
    ).toBeVisible();
  });

  it("shows a stopped one's results so far, and which Cycles it didn't reach", async () => {
    const { data, id, path, run, cycleId } = await started();
    await run();
    await owner
      .updateTable("bulkGenerations")
      .set({ state: "stopped" })
      .where("id", "=", id)
      .execute();
    await owner
      .updateTable("bulkGenerationCycles")
      .set({ outcome: null, generationId: null })
      .where("bulkGenerationId", "=", id)
      .where("supplementaryCycleId", "=", cycleId)
      .execute();
    renderAt(path, data);

    const shown = await page();
    expect(shown).toHaveTextContent("Stopped");
    expect(within(shown).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "stopped",
    );
    expect(shown).toHaveTextContent("1 of 2 Cycles");
    expect(
      within(shown).getByRole("region", { name: "Totals" }),
    ).toHaveTextContent("Drafts made13");
    expect(itemsOf(shown, "Cycles")).toHaveLength(1);
    expect(
      itemsOf(shown, "Not reached").map(({ textContent }) => textContent),
    ).toEqual([expect.stringMatching(/Quarterly bonus$/)]);
  });

  it.each([
    ["all-legal-entities", () => "Every Legal Entity"],
    ["legal-entity", (legalName: string) => `Every Pay group of ${legalName}`],
    [
      "pay-group",
      (legalName: string) => `Every Cycle of Monthly · ${legalName}`,
    ],
  ] as const)("says what one for %s covers", async (scope, words) => {
    const { data, id, path, legalEntityId, payGroupId } = await started();
    await owner
      .updateTable("bulkGenerations")
      .set({
        scope,
        legalEntityId: scope === "legal-entity" ? legalEntityId : null,
        payGroupId: scope === "pay-group" ? payGroupId : null,
      })
      .where("id", "=", id)
      .execute();
    const legalEntity = await data.findLegalEntity(legalEntityId);
    renderAt(path, data);

    expect(
      within(await page()).getByText(words(legalEntity!.legalName)),
    ).toBeVisible();
  });

  it("leaves each Generation it made on its Pay group's page, as any other", async () => {
    const { data, run, payGroupId } = await started();
    await run();
    renderAt(`/schedules/${payGroupId}/generations`, data);

    const generations = await screen.findByRole("list", {
      name: "Generations",
    });
    expect(
      within(generations)
        .getAllByRole("link")
        .map(({ textContent }) => textContent),
    ).toEqual([
      expect.stringMatching(/^Quarterly bonus.*Alice.*5 drafted/),
      expect.stringMatching(/^Regular.*Alice.*13 drafted/),
    ]);
  });

  it("says one that was cut off has stopped, and doesn't refresh it", async () => {
    const { data, id, path } = await started();
    await cutOff(id);
    const read = vi.spyOn(data, "findBulkGeneration");
    renderAt(path, data);

    expect(await page()).toHaveTextContent("Stopped");
    expect(within(await page()).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "stopped",
    );
    expect(await page()).toHaveTextContent("0 of 2 Cycles");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read).toHaveBeenCalledOnce();
  });

  it("says how many Cycles a stopped one has left, and generates them for the User who started it", async () => {
    const { data, id, path } = await started();
    renderAt(`${path}?q=payroll`, data);
    await page();
    // It's watched until it stops, so what's shown is the refreshed page.
    await cutOff(id);
    await vi.advanceTimersByTimeAsync(2000);
    const button = await screen.findByRole("button", generateTheRest);
    expect(await page()).toHaveTextContent("Stopped");
    expect(await page()).toHaveTextContent("It stopped with 2 Cycles left.");

    fireEvent.click(button);

    expect(
      await screen.findByText("Started generating the rest of the Schedules"),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect(await page()).toHaveTextContent("Running"),
    );
    expect(screen.queryByRole("button", generateTheRest)).toBeNull();
    expect(location()).toBe(`${path}?q=payroll`);

    await runBulkGeneration(db, { id, launch: 2 });
    await vi.advanceTimersByTimeAsync(2000);
    await waitFor(async () =>
      expect(await page()).toHaveTextContent("Finished"),
    );
  });

  it("offers the rest to no other Administrator, and refuses them", async () => {
    const { id, path } = await started();
    await cutOff(id);
    const bob = asUser("Bob");
    renderAt(path, bob);

    expect(await page()).toHaveTextContent("It stopped with 2 Cycles left.");
    expect(screen.queryByRole("button", generateTheRest)).toBeNull();
    await expect(submitRest(id, bob)).rejects.toMatchObject({
      init: { status: 403 },
    });
    expect((await bob.findBulkGeneration(id))!.state).toBe("stopped");
  });

  it("refuses the rest while the User has another running, with a link to it", async () => {
    const { data, id, path, payGroupId } = await started();
    await cutOff(id);
    const other = await data.startBulkGeneration(
      {
        kind: "pay-group",
        payGroupId,
      },
      "all",
    );
    if (!other.ok) throw new Error(other.failure);
    renderAt(`${path}?q=payroll`, data);

    fireEvent.click(await screen.findByRole("button", generateTheRest));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You have another Bulk generation running");
    expect(within(alert).getByRole("link")).toHaveAttribute(
      "href",
      `/schedules/bulk-generations/${other.value.id}?q=payroll`,
    );
    expect(await page()).toHaveTextContent("Stopped");
  });

  it("shows how it stands when the rest was already asked for elsewhere", async () => {
    const { data, id, path } = await started();
    await cutOff(id);
    renderAt(path, data);
    const button = await screen.findByRole("button", generateTheRest);
    await data.generateRest(id, "all");

    fireEvent.click(button);

    await waitFor(async () =>
      expect(await page()).toHaveTextContent("Running"),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["an unknown", "01KJ4M8Z2B3W5Q6R7T8V9PG999"],
    ["a malformed", "x"],
  ])("isn't found for %s id", async (_, id) => {
    const { data } = await started();
    renderAt(`/schedules/bulk-generations/${id}`, data);

    expect(
      await screen.findByRole("heading", {
        name: "Bulk generation not found",
      }),
    ).toBeInTheDocument();
  });
});
