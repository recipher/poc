import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { location, renderAt } from "../test/render";

// A Worker's own Working pattern, read-only, from My time off. Each case
// takes its own Worker.

const db = await testDb<DB>();
const data = createTimeData(db);
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const patterns = createWorkingPatternsData(db, tom, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const thandi = inCountry("ZA");

/** The plain Worker who owns `worker`, and may do nothing else. */
const plainWorker = (worker: { id: string; email: string }) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  workingPatterns: patterns,
  policies: createPoliciesData(db, tom, memoryPublisher()),
  timeOff: createTimeOffData(db, tom, memoryPublisher()),
  today: "2026-12-16",
});

beforeAll(async () => {
  const added = await patterns.addPattern(
    {
      workerId: thandi.id,
      from: "2026-09-07",
      weeks: 1,
      minutes: [450, 450, 450, 450, 0, 0, 0],
    },
    "2026-12-16",
  );
  if (!added.ok) throw new Error(`Refused: ${added.failure}`);
});

describe("My Working pattern", () => {
  it("shows a plain Worker their own Working pattern, with no way to change it", async () => {
    renderAt("/my-time-off/working-pattern", data, plainWorker(thandi));

    expect(
      await screen.findByText(
        "Today: Mon–Thu, 7h 30m a day · 30h a week, since 7 Sept 2026.",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("listitem", { name: "From 7 Sept 2026" }),
    ).toBeVisible();
    expect(screen.getByText(/Your Approver sets it/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Add a Working pattern" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("is linked from My time off", async () => {
    renderAt("/my-time-off", data, plainWorker(thandi));

    fireEvent.click(
      await screen.findByRole("link", { name: "My Working pattern" }),
    );

    await waitFor(() =>
      expect(location()).toBe("/my-time-off/working-pattern"),
    );
    expect(
      within(
        await screen.findByRole("list", { name: "Working patterns" }),
      ).getByRole("listitem", { name: "From 7 Sept 2026" }),
    ).toBeVisible();
  });

  it("goes to / for a User who owns no Worker", async () => {
    renderAt("/my-time-off/working-pattern", data, {
      ...plainWorker(thandi),
      email: "nobody@example.com",
      grants: {},
    });

    await waitFor(() => expect(location()).toBe("/"));
  });
});
