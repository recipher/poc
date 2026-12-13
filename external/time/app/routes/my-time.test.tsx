import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const policies = createPoliciesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const acme = seededAccount("Acme Construction");
const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = worker("Sanne Visser");
const kenji = worker("Kenji Watanabe");

/** The User who owns `worker`'s Worker, and no other. */
const ownerOf = (worker: { id: string; email: string }) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  policies,
});

/** The months the page shows, by their headings. */
const months = async () => {
  await screen.findByRole("heading", { name: "My time", level: 1 });
  return screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent);
};

const calendarYear = (year: number) =>
  [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ].map((month) => `${month} ${year}`);

beforeAll(async () => {
  // Japan's Leave year starts on 1 April; Acme closes for Christmas Eve.
  const japan = await policies.addPolicy("JP", null);
  if (!japan.ok) throw new Error("Japan's Policy wasn't added");
  await policies.setLeaveYear(japan.value.id, { day: 1, month: 4 });
  await owner
    .updateTable("accountCopies")
    .set({
      closures: JSON.stringify([
        { date: "2026-12-24", name: "Christmas shutdown" },
      ]),
    })
    .where("id", "=", acme)
    .execute();
});

describe("/my-time", () => {
  it("shows the Leave year today falls in", async () => {
    renderAt("/my-time", data, { ...ownerOf(sanne), today: "2026-06-15" });

    expect(await months()).toEqual(calendarYear(2026));
    expect(
      screen.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
    ).toBeVisible();
  });

  it("follows the Leave year the Worker's Effective Policy starts", async () => {
    renderAt("/my-time", data, { ...ownerOf(kenji), today: "2026-02-01" });

    expect(await months()).toEqual([
      ...calendarYear(2025).slice(3),
      ...calendarYear(2026).slice(0, 3),
    ]);
    expect(
      screen.getByText("Leave year 1 Apr 2025 – 31 Mar 2026"),
    ).toBeVisible();
  });

  it("goes to / for a User who owns no Worker", async () => {
    renderAt("/my-time/2026", data, {
      email: "tom@example.com",
      grants: {},
      policies,
    });

    await waitFor(() => expect(location()).toBe("/"));
  });
});

describe("/my-time/:year", () => {
  it("shows the Leave year starting in :year, whatever today is", async () => {
    renderAt("/my-time/2028", data, { ...ownerOf(sanne), today: "2026-06-15" });

    expect(await months()).toEqual(calendarYear(2028));
  });

  it("switches to the Leave year before or after", async () => {
    renderAt("/my-time/2028", data, ownerOf(sanne));

    const years = await screen.findByRole("navigation", {
      name: "Leave years",
    });
    expect(
      within(years).getByRole("link", { name: "Previous Leave year" }),
    ).toHaveAttribute("href", "/my-time/2027");
    expect(
      within(years).getByRole("link", { name: "Next Leave year" }),
    ).toHaveAttribute("href", "/my-time/2029");
  });

  it.each(["26", "next", "2026x"])("is Not found for %s", async (year) => {
    renderAt(`/my-time/${year}`, data, ownerOf(sanne));

    expect(
      await screen.findByRole("heading", { name: /not found/i }),
    ).toBeVisible();
  });
});

describe("the calendar", () => {
  it("marks the Worker's days, their Account's Closures and today", async () => {
    renderAt("/my-time/2026", data, { ...ownerOf(sanne), today: "2026-12-23" });
    await months();

    for (const label of [
      "Wednesday 23 December 2026: Working day, today",
      "Thursday 24 December 2026: Christmas shutdown (Closure)",
      "Friday 25 December 2026: Christmas Day (Holiday)",
      "Saturday 26 December 2026: Weekend",
      "Monday 28 December 2026: Working day",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(
      screen.getByLabelText(/^Wednesday 23 December 2026/),
    ).toHaveAttribute("aria-current", "date");
  });

  it("shows a year with no Country-year held from the Working week and Closures", async () => {
    renderAt("/my-time/2030", data, ownerOf(sanne));
    await months();

    expect(
      screen.getByLabelText("Wednesday 25 December 2030: Working day"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Saturday 28 December 2030: Weekend"),
    ).toBeInTheDocument();
  });

  it("has a key", async () => {
    renderAt("/my-time", data, ownerOf(sanne));

    const key = await screen.findByRole("region", { name: "Key" });
    for (const mark of ["Weekend", "Holiday", "Closure", "Today"]) {
      expect(within(key).getByText(mark)).toBeVisible();
    }
  });
});
