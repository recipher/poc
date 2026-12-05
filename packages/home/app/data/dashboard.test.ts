import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createDashboardData } from "./dashboard.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createDashboardData(db, author);

describe("Home's dashboard", () => {
  it("lists the key figures in order", async () => {
    const { stats } = await data.getDashboard();

    expect(stats).toEqual([
      { label: "Active workers", value: "42", change: "+3 since last week" },
      { label: "Open accounts", value: "128", change: "+5 since last week" },
      { label: "Jobs this week", value: "317", change: "+12% on last week" },
      { label: "Revenue", value: "£48,250", change: "+8% on last week" },
    ]);
  });

  it("lists recent activity newest first, each `at` a Date", async () => {
    const { activity } = await data.getDashboard();

    expect(activity).toHaveLength(6);
    expect(activity[0]).toEqual({
      id: "01M8XMGFJ069AZ61PTSJ3HJ5K9",
      at: new Date("2026-12-03T09:42:00Z"),
      text: "Alice Chen completed a boiler service in London",
    });
    expect(activity.at(-1)?.text).toBe("Fairway Lettings cancelled their plan");
    const times = activity.map(({ at }) => at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("charts the week from Mon to Sun", async () => {
    const { week } = await data.getDashboard();

    expect(week).toEqual([
      { day: "Mon", jobs: 58 },
      { day: "Tue", jobs: 64 },
      { day: "Wed", jobs: 71 },
      { day: "Thu", jobs: 49 },
      { day: "Fri", jobs: 53 },
      { day: "Sat", jobs: 17 },
      { day: "Sun", jobs: 5 },
    ]);
  });

  it("lists only the 10 newest activities", async () => {
    // Later than any seeded activity: 2026-12-04T00:00Z onwards, a minute apart.
    const later = Array.from({ length: 6 }, (_, i) => ({
      id: `01M8ZQ${i}0000000000000000000`,
      at: new Date(Date.UTC(2026, 11, 4, 0, i)),
      text: `Later ${i}`,
    }));
    await owner.insertInto("activity").values(later).execute();

    const { activity } = await data.getDashboard();

    expect(activity.map(({ text }) => text)).toEqual([
      "Later 5",
      "Later 4",
      "Later 3",
      "Later 2",
      "Later 1",
      "Later 0",
      "Alice Chen completed a boiler service in London",
      "Cobalt Facilities started a trial",
      "Ben Okafor was assigned a rewiring job in Manchester",
      "Harbour Property Group added 12 seats",
    ]);
  });
});
