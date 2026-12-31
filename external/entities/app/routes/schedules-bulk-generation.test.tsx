import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { runBulkGeneration } from "../data/bulk-generation-run.server";
import {
  createEntitiesData,
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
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
  const result = await data.startBulkGeneration({
    kind: "pay-group",
    payGroupId: added.payGroupId,
  });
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

const page = async () =>
  within(
    await screen.findByRole("region", { name: "Selected pay group" }),
  ).findByRole("article", { name: "Bulk generation" });

describe("/schedules/bulk-generations/:id", () => {
  it("shows what a running one covers, its months, who started it, and how far it has got", async () => {
    const { data, path } = await started();
    renderAt(path, data);

    const shown = await page();
    expect(shown).toHaveTextContent(/Every cycle of Monthly · Payroll \w+ Ltd/);
    expect(shown).toHaveTextContent("Dec 2026 – Dec 2027");
    expect(shown).toHaveTextContent("Started by Alice");
    expect(
      within(shown).getByRole("progressbar", { name: "Cycles done" }),
    ).toHaveAttribute("aria-valuenow", "0");
    expect(shown).toHaveTextContent("0 of 2 cycles");
    expect(
      within(shown).queryByRole("region", { name: "Totals" }),
    ).not.toBeInTheDocument();
  });

  it("refreshes itself about every 2 s until it ends, then shows its totals, reloading nothing else", async () => {
    const { data, path, run } = await started();
    const searched = vi.spyOn(data, "searchSchedules");
    const read = vi.spyOn(data, "findBulkGeneration");
    renderAt(path, data);
    expect(await page()).toHaveTextContent("0 of 2 cycles");

    await run();
    await vi.advanceTimersByTimeAsync(2000);

    const totals = await within(await page()).findByRole("region", {
      name: "Totals",
    });
    expect(totals).toHaveTextContent("Generated2");
    expect(await page()).toHaveTextContent("Finished");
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
    expect(await page()).toHaveTextContent("0 of 2 cycles");

    visibility = "visible";
    await vi.advanceTimersByTimeAsync(2000);
    await waitFor(async () =>
      expect(await page()).toHaveTextContent("Finished"),
    );
  });

  it("lists what became of each Cycle, saying why one was refused", async () => {
    const { data, path, run, cycleId } = await started();
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", cycleId)
      .execute();
    await run();
    renderAt(path, data);

    const results = within(await page()).getByRole("list", { name: "Cycles" });
    expect(
      within(results)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual([
      expect.stringMatching(/Regular.*Generated$/),
      expect.stringMatching(
        /Quarterly bonus.*This cycle has been archived, so its schedules can’t be generated\.$/,
      ),
    ]);
  });

  it("says one that was cut off has stopped, and doesn't refresh it", async () => {
    const { data, id, path } = await started();
    await cutOff(id);
    const read = vi.spyOn(data, "findBulkGeneration");
    renderAt(path, data);

    expect(await page()).toHaveTextContent("Stopped");
    expect(await page()).toHaveTextContent("0 of 2 cycles");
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
    expect(await page()).toHaveTextContent("It stopped with 2 cycles left.");

    await userEvent.click(button);

    expect(
      await screen.findByText("Started generating the rest of the schedules"),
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

    expect(await page()).toHaveTextContent("It stopped with 2 cycles left.");
    expect(screen.queryByRole("button", generateTheRest)).toBeNull();
    await expect(submitRest(id, bob)).rejects.toMatchObject({
      init: { status: 403 },
    });
    expect((await bob.findBulkGeneration(id))!.state).toBe("stopped");
  });

  it("refuses the rest while the User has another running, with a link to it", async () => {
    const { data, id, path, payGroupId } = await started();
    await cutOff(id);
    const other = await data.startBulkGeneration({
      kind: "pay-group",
      payGroupId,
    });
    if (!other.ok) throw new Error(other.failure);
    renderAt(`${path}?q=payroll`, data);

    await userEvent.click(await screen.findByRole("button", generateTheRest));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You have another bulk generation running");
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
    await data.generateRest(id);

    await userEvent.click(button);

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
