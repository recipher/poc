import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Insertable } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB, Syncs } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import type { SyncFailure } from "../sync/types.ts";
import { location, renderAt, shownAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";

// The tests start and finish Sync runs, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const data = createHolidaysData(db, alice);

beforeEach(async () => {
  await owner.deleteFrom("syncs").execute();
  await owner.deleteFrom("holidays").execute();
});

afterEach(() => {
  vi.useRealTimers();
});

const syncColumn = () =>
  screen.getByRole("region", { name: "Synchronize Holidays" });
const findSyncColumn = () =>
  screen.findByRole("region", { name: "Synchronize Holidays" });

/**
 * A Sync run as Sync's core leaves one, started an hour ago by Alice:
 * finished cleanly, after five minutes, unless `run` says otherwise.
 */
async function addRun(
  run: Partial<Omit<Insertable<Syncs>, "failures">> & {
    year: number;
    failures?: SyncFailure[];
  },
) {
  const started = new Date(Date.now() - 60 * 60 * 1000);
  const id = newId();
  await owner
    .insertInto("syncs")
    .values({
      id,
      startedBy: { id: alice.id, name: alice.name, email: alice.email },
      startedAt: started,
      finishedAt: new Date(started.getTime() + 5 * 60 * 1000),
      outcome: "finished",
      countriesDone: 249,
      countriesTotal: 249,
      ...run,
      failures: JSON.stringify(run.failures ?? []),
    })
    .execute();
  return id;
}

/** Adds a Holiday in `year`, in use unless it's Removed or Dropped. */
async function addHoliday(
  year: number,
  { removed = false, dropped = false } = {},
) {
  const author = { id: alice.id, name: alice.name, email: alice.email };
  await owner
    .insertInto("holidays")
    .values({
      id: newId(),
      country: "GB",
      year,
      name: "Holiday",
      date: `${year}-05-04`,
      removed,
      dropped,
      createdBy: author,
      updatedBy: author,
    })
    .execute();
}

describe("the Sync page", () => {
  it("opens from the App header's Sync, keeping the Countries' search", async () => {
    renderAt("/?q=uni", data);

    await screen.findByRole("region", { name: "Holidays" });
    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Sync",
      }),
    );

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Synchronize Holidays",
      }),
    ).toBeInTheDocument();
    expect(location()).toBe("/sync?q=uni");
  });

  it("keeps Sync in the App header while it's open", async () => {
    renderAt("/sync?q=uni", data);
    await screen.findByRole("heading", {
      level: 2,
      name: "Synchronize Holidays",
    });

    expect(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Sync",
      }),
    ).toHaveAttribute("href", "/sync?q=uni");
    expect(screen.getAllByRole("heading", { level: 1 })).toEqual([
      screen.getByRole("heading", { level: 1, name: "Holidays" }),
    ]);
  });

  it("replaces the second and third columns, with its ← to / while the Countries are hidden", async () => {
    renderAt("/sync?q=uni", data);
    await screen.findByRole("heading", {
      level: 2,
      name: "Synchronize Holidays",
    });

    expect(shownAt(syncColumn())).toEqual({ sm: true, md: true, lg: true });
    const countries = screen.getByRole("region", { name: "Holidays" });
    expect(shownAt(countries)).toEqual({ sm: false, md: true, lg: true });
    const back = within(syncColumn()).getByRole("link", {
      name: "All countries",
    });
    expect(back).toHaveAttribute("href", "/?q=uni");
    expect(shownAt(back)).toEqual({ sm: true, md: false, lg: false });
    // In a row of its own with the heading, not stacked above it in the column.
    expect(back.parentElement).not.toBe(syncColumn());
    expect(back.nextElementSibling).toBe(
      within(syncColumn()).getByRole("heading", {
        level: 2,
        name: "Synchronize Holidays",
      }),
    );
  });
});

describe("the year select", () => {
  const offered = async () => {
    const year = within(await findSyncColumn()).getByRole("combobox", {
      name: "Year",
    });
    fireEvent.keyDown(year, { key: "Enter" });
    const options = await screen.findAllByRole("option");
    return options.map((option) => option.textContent);
  };

  it("offers last year, this year, the next two, and every year with a Sync or Holidays", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
    await addRun({ year: 2020 });
    await data.addHoliday("GB", 2031, {
      name: "Christmas Day",
      date: "2031-12-25",
      observed: null,
    });
    renderAt("/sync", data);

    expect(
      within(await findSyncColumn()).getByRole("combobox", { name: "Year" }),
    ).toHaveTextContent("2026");
    expect(await offered()).toEqual([
      "2020",
      "2025",
      "2026",
      "2027",
      "2028",
      "2031",
    ]);
  });

  it("shows the year `?year=` names, offering it too", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
    renderAt("/sync?year=2035", data);

    expect(
      within(await findSyncColumn()).getByRole("combobox", { name: "Year" }),
    ).toHaveTextContent("2035");
    expect(await offered()).toEqual(["2025", "2026", "2027", "2028", "2035"]);
  });

  it("moves to the year picked, keeping the Countries' search", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
    renderAt("/sync?q=uni&year=2027", data);

    await offered();
    fireEvent.click(await screen.findByRole("option", { name: "2028" }));

    await waitFor(() => expect(location()).toBe("/sync?q=uni&year=2028"));
  });
});

describe("starting a Sync", () => {
  const running = () => screen.getByRole("region", { name: "Running Sync" });

  it("starts the year picked at once and launches it, with a toast, then shows it running", async () => {
    const launched: string[] = [];
    const launching = createHolidaysData(db, alice, {
      launch: (id) => {
        launched.push(id);
      },
    });
    renderAt("/sync?year=2027", launching);

    fireEvent.click(
      within(await findSyncColumn()).getByRole("button", { name: "Sync" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "2027’s Sync started",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      await screen.findByRole("region", { name: "Running Sync" }),
    ).toHaveTextContent(/2027.*Started by Alice/);
    expect(launched).toHaveLength(1);
  });

  it("is disabled while a run is going, saying which year is running", async () => {
    await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
    });
    renderAt("/sync?year=2028", data);

    const column = await findSyncColumn();
    expect(within(column).getByRole("button", { name: "Sync" })).toBeDisabled();
    expect(column).toHaveTextContent(
      "2027’s Sync is running; you can start another once it finishes.",
    );
  });

  it("says one is already running when another started since the page loaded, and shows it", async () => {
    renderAt("/sync?year=2027", data);
    const button = within(await findSyncColumn()).getByRole("button", {
      name: "Sync",
    });
    await createHolidaysData(db, bob).startSync(2026);

    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A Sync is already running",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(running()).toHaveTextContent(/2026.*Started by Bob/),
    );
  });

  it("can start while the running one is stuck past 15 minutes, which fails it", async () => {
    await addRun({
      year: 2026,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(Date.now() - 20 * 60 * 1000),
    });
    renderAt("/sync?year=2027", data);

    const column = await findSyncColumn();
    expect(running()).toHaveTextContent(/stopped responding/);
    fireEvent.click(within(column).getByRole("button", { name: "Sync" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "2027’s Sync started",
    );
    await waitFor(() => expect(running()).toHaveTextContent(/^2027/));
  });

  it.each([
    ["the network drops", networkFailure],
    ["the server errs", serverError],
  ])("says it couldn't start when %s", async (_, server) => {
    renderAt("/sync?year=2027", data, { server });

    fireEvent.click(
      within(await findSyncColumn()).getByRole("button", { name: "Sync" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t start 2027’s Sync: something went wrong. Try again.",
    );
  });
});

describe("the running card", () => {
  it("shows the year, who started it and when, its progress, counts and failed Countries so far", async () => {
    await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(Date.now() - 2 * 60 * 1000),
      countriesDone: 40,
      countriesFailed: 2,
      added: 31,
      updated: 4,
      dropped: 1,
      kept: 2,
      failures: [
        { country: "FR", reason: "source" },
        { country: "GB", reason: "unknown-region", region: "GB-XYZ" },
      ],
    });
    renderAt("/sync?q=uni", data);

    const card = await screen.findByRole("region", { name: "Running Sync" });
    expect(within(card).getByRole("heading", { name: "2027" })).toBeVisible();
    expect(card).toHaveTextContent("Started by Alice 2 minutes ago");
    expect(within(card).getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
    expect(within(card).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "running",
    );
    expect(card).toHaveTextContent("40 of 249 Countries");
    expect(card).toHaveTextContent(
      "31 added, 4 updated, 1 dropped, 2 kept as changed by hand",
    );
    const failed = within(card).getByRole("list", { name: "Failed Countries" });
    expect(
      within(failed)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "FranceHolidayAPI error",
      "United Kingdomunknown Region gb-xyz",
    ]);
    expect(
      within(failed).getByRole("link", { name: /United Kingdom/ }),
    ).toHaveAttribute("href", "/countries/gb/2027?q=uni");
  });

  it("isn't there while no run is going", async () => {
    await addRun({ year: 2027 });
    renderAt("/sync", data);

    await findSyncColumn();
    expect(
      screen.queryByRole("region", { name: "Running Sync" }),
    ).not.toBeInTheDocument();
  });
});

describe("while a run is going", () => {
  let visibility: DocumentVisibilityState = "visible";

  beforeEach(() => {
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility,
    );
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Sync's core recording `done` Countries done. */
  const progress = (id: string, done: number) =>
    owner
      .updateTable("syncs")
      .set({ countriesDone: done })
      .where("id", "=", id)
      .execute();

  const runningCard = () =>
    screen.findByRole("region", { name: "Running Sync" });

  it("refreshes the page about every 2 s", async () => {
    const id = await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
      countriesDone: 40,
    });
    renderAt("/sync", data);
    expect(await runningCard()).toHaveTextContent("40 of 249 Countries");

    await progress(id, 80);
    vi.advanceTimersByTime(2000);

    await waitFor(async () =>
      expect(await runningCard()).toHaveTextContent("80 of 249 Countries"),
    );
  });

  it("holds off while the tab is hidden", async () => {
    const id = await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
      countriesDone: 40,
    });
    renderAt("/sync", data);
    await runningCard();

    visibility = "hidden";
    await progress(id, 80);
    vi.advanceTimersByTime(6000);
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(await runningCard()).toHaveTextContent("40 of 249 Countries");
  });

  it("keeps the card once the run it watched finishes, its bar done", async () => {
    const id = await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
      countriesDone: 40,
    });
    renderAt("/sync?year=2027", data);
    await runningCard();

    await owner
      .updateTable("syncs")
      .set({ outcome: "finished", finishedAt: new Date(), countriesDone: 249 })
      .where("id", "=", id)
      .execute();
    vi.advanceTimersByTime(2000);

    const card = await screen.findByRole("region", { name: "Finished Sync" });
    expect(card).toHaveTextContent("249 of 249 Countries");
    expect(within(card).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "finished",
    );
  });

  it("keeps the card once the run it watched fails, its bar failed", async () => {
    const id = await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
      countriesDone: 40,
    });
    renderAt("/sync?year=2027", data);
    await runningCard();

    await owner
      .updateTable("syncs")
      .set({ outcome: "failed", reason: "licence", finishedAt: new Date() })
      .where("id", "=", id)
      .execute();
    vi.advanceTimersByTime(2000);

    const card = await screen.findByRole("region", { name: "Failed Sync" });
    expect(card).toHaveTextContent(/^2027Failed/);
    expect(card).toHaveTextContent("40 of 249 Countries");
    expect(within(card).getByRole("progressbar")).toHaveAttribute(
      "data-state",
      "failed",
    );
  });

  it("can't be closed while the run is going", async () => {
    await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
    });
    renderAt("/sync?year=2027", data);

    const card = await runningCard();
    expect(within(card).getByRole("button", { name: "Close" })).toBeDisabled();
  });

  it("closes once the run it watched has ended", async () => {
    const id = await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
    });
    renderAt("/sync?year=2027", data);
    await runningCard();

    await owner
      .updateTable("syncs")
      .set({ outcome: "finished", finishedAt: new Date() })
      .where("id", "=", id)
      .execute();
    vi.advanceTimersByTime(2000);
    const card = await screen.findByRole("region", { name: "Finished Sync" });
    const close = within(card).getByRole("button", { name: "Close" });
    expect(close).toBeEnabled();

    fireEvent.click(close);

    expect(
      screen.queryByRole("region", { name: "Finished Sync" }),
    ).not.toBeInTheDocument();
  });

  it("stops once the run has an outcome", async () => {
    const id = await addRun({
      year: 2027,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
    });
    renderAt("/sync?year=2027", data);
    await runningCard();

    await owner
      .updateTable("syncs")
      .set({ outcome: "finished", finishedAt: new Date(), added: 3 })
      .where("id", "=", id)
      .execute();
    vi.advanceTimersByTime(2000);
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Running Sync" }),
      ).not.toBeInTheDocument(),
    );

    await addRun({
      year: 2028,
      outcome: null,
      finishedAt: null,
      startedAt: new Date(),
    });
    vi.advanceTimersByTime(6000);
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(
      screen.queryByRole("region", { name: "Running Sync" }),
    ).not.toBeInTheDocument();
  });
});

describe("the Years table", () => {
  const ago = (ms: number) => new Date(Date.now() - ms);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  const table = async () =>
    within(await findSyncColumn()).getByRole("table", { name: "Years" });
  /** When a run started, as its row says it: "1 Jun 2026, 12:04". */
  const exactly = /\d{1,2} [A-Z][a-z]{2} 20\d\d, \d\d:\d\d/.source;
  /** The year's row in the table. */
  const row = (year: number) =>
    screen.getByRole("rowheader", { name: String(year) }).closest("tr")!;
  const latest = (year: number) =>
    screen.getByRole("region", { name: `${year}’s latest Sync` });

  it("shows each year's latest run, the newest year first, with its outcome, when, who started it and its counts", async () => {
    await addRun({ year: 2026, startedAt: ago(2 * day), added: 9 });
    await addRun({
      year: 2026,
      startedBy: { id: bob.id, name: bob.name, email: bob.email },
      startedAt: ago(hour),
      outcome: "finished-with-failures",
      countriesFailed: 1,
      failures: [{ country: "FR", reason: "save" }],
      added: 312,
      updated: 45,
      dropped: 12,
      kept: 8,
    });
    await addRun({
      year: 2025,
      startedAt: ago(3 * hour),
      outcome: "failed",
      reason: "licence",
    });
    await addRun({
      year: 2027,
      startedAt: ago(5 * minute),
      outcome: null,
      finishedAt: null,
    });
    renderAt("/sync?year=2030", data);

    expect(
      within(await table())
        .getAllByRole("rowheader")
        .map((header) => header.textContent),
    ).toEqual(["2027", "2026", "2025"]);
    expect(row(2026)).toHaveTextContent(
      new RegExp(`Finished with failures${exactly}Bob.*312.*45.*12.*8`),
    );
    expect(row(2025)).toHaveTextContent(new RegExp(`Failed.*${exactly}Alice`));
    expect(row(2027)).toHaveTextContent(new RegExp(`Running${exactly}Alice`));
  });

  it("shows each year's Holidays in use, even when its latest run changed none", async () => {
    await addRun({ year: 2026 });
    await addRun({ year: 2025, outcome: "failed", reason: "other" });
    await addHoliday(2026);
    await addHoliday(2026);
    await addHoliday(2026, { removed: true });
    await addHoliday(2026, { dropped: true });
    renderAt("/sync", data);

    const headers = within(await table())
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers.slice(3, 5)).toEqual(["By", "Holidays"]);
    expect(row(2026)).toHaveTextContent(/Alice\s*2\s*0\s*0\s*0\s*0$/);
    expect(row(2025)).toHaveTextContent(/Alice\s*0\s*0\s*0\s*0\s*0$/);
  });

  it("calls a clean run's year Synced", async () => {
    await addRun({ year: 2026 });
    renderAt("/sync", data);

    await table();
    expect(row(2026)).toHaveTextContent(new RegExp(`Synced${exactly}`));
  });

  it("says when a year whose latest run failed was last Synced, or that it never fully was", async () => {
    await addRun({
      year: 2027,
      startedAt: ago(3 * day + hour),
      finishedAt: ago(3 * day),
    });
    await addRun({ year: 2027, outcome: "failed", reason: "other" });
    await addRun({ year: 2028, outcome: "failed", reason: "key-refused" });
    renderAt("/sync", data);

    await table();
    expect(row(2027)).toHaveTextContent("Last Synced 3 days ago");
    expect(within(row(2027)).getByText("3 days ago")).toHaveAttribute(
      "title",
      expect.stringMatching(new RegExp(`^${exactly}$`)),
    );
    expect(row(2028)).toHaveTextContent("Never fully Synced");
  });

  it("links each year to its open row, keeping the Countries' search", async () => {
    await addRun({ year: 2026 });
    renderAt("/sync?q=uni&year=2030", data);

    await table();
    fireEvent.click(within(row(2026)).getByRole("link", { name: "2026" }));

    await waitFor(() => expect(location()).toBe("/sync?q=uni&year=2026"));
    expect(
      await screen.findByRole("region", { name: "2026’s latest Sync" }),
    ).toBeInTheDocument();
  });

  it("opens a failed run's row with its reason, how far it got and its failed Countries", async () => {
    await addRun({
      year: 2027,
      outcome: "failed",
      reason: "licence",
      countriesDone: 40,
      countriesFailed: 2,
      failures: [
        { country: "DE", reason: "save" },
        { country: "GB", reason: "unknown-region", region: "GB-XYZ" },
      ],
    });
    renderAt("/sync?q=uni&year=2027", data);

    await table();
    const open = latest(2027);
    expect(within(open).getByRole("note")).toHaveTextContent(
      "HolidayAPI rejected our licence, or our quota ran out. It stopped after 40 of 249 Countries.",
    );
    const failed = within(open).getByRole("list", { name: "Failed Countries" });
    expect(
      within(failed)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Germanycouldn’t save", "United Kingdomunknown Region gb-xyz"]);
    expect(
      within(failed).getByRole("link", { name: /Germany/ }),
    ).toHaveAttribute("href", "/countries/de/2027?q=uni");
  });

  it.each([
    ["key-refused", "HolidayAPI refused our key."],
    ["other", "Something went wrong."],
    ["stopped-responding", "It stopped responding."],
  ] as const)("gives a run failed for %s its reason", async (reason, text) => {
    await addRun({ year: 2027, outcome: "failed", reason });
    renderAt("/sync?year=2027", data);

    await table();
    expect(latest(2027)).toHaveTextContent(text);
  });

  it("opens a clean run's row with its counts, labelled", async () => {
    await addRun({
      year: 2026,
      outcome: "finished-with-failures",
      countriesFailed: 1,
      failures: [{ country: "FR", reason: "source" }],
      added: 312,
      updated: 45,
      dropped: 12,
      kept: 8,
    });
    await addHoliday(2026);
    renderAt("/sync?year=2026", data);

    await table();
    const open = latest(2026);
    expect(open).toHaveTextContent(
      "2026 has 1 Holiday. 312 added, 45 updated, 12 dropped, 8 kept as changed by hand",
    );
    expect(
      within(open).getByRole("link", { name: /France.*HolidayAPI error/ }),
    ).toHaveAttribute("href", "/countries/fr/2026");
  });

  it("opens a running run's row saying it's still running, with its counts so far", async () => {
    await addRun({
      year: 2027,
      startedAt: ago(minute),
      finishedAt: null,
      outcome: null,
      countriesDone: 40,
      added: 5,
    });
    renderAt("/sync?year=2027", data);

    await table();
    expect(latest(2027)).toHaveTextContent(
      "It’s still running: 40 of 249 Countries done so far, 5 added, 0 updated, 0 dropped, 0 kept as changed by hand.",
    );
  });

  it("leads a year's open row with its Holidays in use, or says it has none", async () => {
    await addRun({ year: 2026 });
    await addRun({ year: 2025, outcome: "failed", reason: "other" });
    await addHoliday(2026);
    await addHoliday(2026);
    renderAt("/sync?year=2026", data);

    await table();
    expect(latest(2026)).toHaveTextContent(/^2026 has 2 Holidays\. 0 added/);

    fireEvent.click(screen.getByRole("link", { name: "2025" }));
    await waitFor(() =>
      expect(latest(2025)).toHaveTextContent(/^2025 has no Holidays\./),
    );
  });

  it("says a year with no runs has never been Synced", async () => {
    await addRun({ year: 2026 });
    renderAt("/sync?year=2028", data);

    await table();
    expect(await findSyncColumn()).toHaveTextContent(
      "2028 has never been Synced.",
    );
    expect(
      screen.queryByRole("region", { name: /latest Sync/ }),
    ).not.toBeInTheDocument();
  });

  it("isn't there before any Sync, which says the year has never been Synced", async () => {
    renderAt("/sync?year=2027", data);

    const column = await findSyncColumn();
    expect(
      within(column).queryByRole("table", { name: "Years" }),
    ).not.toBeInTheDocument();
    expect(column).toHaveTextContent("2027 has never been Synced.");
  });
});

describe("the Holidays column", () => {
  const day = 24 * 60 * 60 * 1000;
  const holidaysColumn = () =>
    screen.findByRole("region", { name: "United Kingdom" });

  it("says when the year was last Synced: its latest run that finished, with or without failures", async () => {
    await addRun({
      year: 2027,
      startedAt: new Date(Date.now() - 5 * day),
      finishedAt: new Date(Date.now() - 5 * day),
    });
    await addRun({
      year: 2027,
      outcome: "finished-with-failures",
      startedAt: new Date(Date.now() - 3 * day - 60_000),
      finishedAt: new Date(Date.now() - 3 * day),
    });
    await addRun({ year: 2027, outcome: "failed", reason: "other" });
    await addRun({ year: 2026 });
    renderAt("/countries/gb/2027", data);

    const column = await holidaysColumn();
    expect(column).toHaveTextContent("Last Synced 3 days ago");
    expect(column).not.toHaveTextContent("hasn’t been Synced");
    expect(within(column).getByText("3 days ago")).toHaveAttribute("title");
  });

  it("says a year that hasn't been Synced so, linking to its Sync, keeping the Countries' search but not the Region", async () => {
    await addRun({ year: 2027, outcome: "failed", reason: "other" });
    renderAt("/countries/gb/2027?q=uni&region=gb-sct", data);

    const column = await holidaysColumn();
    expect(column).toHaveTextContent("2027 hasn’t been Synced.");
    expect(column).not.toHaveTextContent("Last Synced");
    expect(
      within(column).getByRole("link", { name: "Sync 2027" }),
    ).toHaveAttribute("href", "/sync?q=uni&year=2027");
  });
});
