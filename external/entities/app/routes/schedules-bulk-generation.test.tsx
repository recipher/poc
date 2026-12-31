import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { runBulkGeneration } from "../data/bulk-generation-run.server";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";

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

/** A Bulk generation of a Pay group's Regular cycle and one Supplementary. */
async function started() {
  const data = createEntitiesData(
    db,
    { id: `auth0|${newId()}`, name: "Alice", email: "alice@example.com" },
    memoryPublisher(),
  );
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
    await owner
      .updateTable("bulkGenerations")
      .set({ launchedAt: new Date("2026-01-01T00:00:00Z") })
      .where("id", "=", id)
      .execute();
    const read = vi.spyOn(data, "findBulkGeneration");
    renderAt(path, data);

    expect(await page()).toHaveTextContent("Stopped");
    expect(await page()).toHaveTextContent("0 of 2 cycles");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read).toHaveBeenCalledOnce();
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
