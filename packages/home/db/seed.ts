import type { Seed } from "@poc/db";
import type { Insertable } from "kysely";

import type { Activity, DB, Stats, Week } from "./types.ts";

/** Today's key figures, in order: the only copy. */
export const stats = [
  {
    position: 1,
    label: "Active workers",
    value: "42",
    change: "+3 since last week",
  },
  {
    position: 2,
    label: "Open accounts",
    value: "128",
    change: "+5 since last week",
  },
  {
    position: 3,
    label: "Jobs this week",
    value: "317",
    change: "+12% on last week",
  },
  {
    position: 4,
    label: "Revenue",
    value: "£48,250",
    change: "+8% on last week",
  },
] satisfies Insertable<Stats>[];

/** Today's recent activity, each ULID's time its `at`. */
export const activity = [
  {
    id: "01M8XMGFJ069AZ61PTSJ3HJ5K9",
    at: new Date("2026-12-03T09:42:00Z"),
    text: "Alice Chen completed a boiler service in London",
  },
  {
    id: "01M8XJZ1H0JKK658V5E4HQGHD6",
    at: new Date("2026-12-03T09:15:00Z"),
    text: "Cobalt Facilities started a trial",
  },
  {
    id: "01M8XHH8P0H87A5BMGY2B0GEZG",
    at: new Date("2026-12-03T08:50:00Z"),
    text: "Ben Okafor was assigned a rewiring job in Manchester",
  },
  {
    id: "01M8VVEXK0XTKSCJ79F507RTZT",
    at: new Date("2026-12-02T17:05:00Z"),
    text: "Harbour Property Group added 12 seats",
  },
  {
    id: "01M8VJK3J0A922XGX9SB15G77T",
    at: new Date("2026-12-02T14:30:00Z"),
    text: "Chloe Martin went on leave",
  },
  {
    id: "01M8V7Q6R0PXAD0SY773TBN78C",
    at: new Date("2026-12-02T11:20:00Z"),
    text: "Fairway Lettings cancelled their plan",
  },
] satisfies Insertable<Activity>[];

/** Today's jobs each day, by ISO weekday: 1 is Monday. */
export const week = [
  { day: 1, jobs: 58 },
  { day: 2, jobs: 64 },
  { day: 3, jobs: 71 },
  { day: 4, jobs: 49 },
  { day: 5, jobs: 53 },
  { day: 6, jobs: 17 },
  { day: 7, jobs: 5 },
] satisfies Insertable<Week>[];

/**
 * Today's dashboard. Upserts, so it puts a changed row back and leaves other
 * rows alone.
 */
export const seed: Seed<DB> = async (db) => {
  await db
    .insertInto("stats")
    .values(stats)
    .onConflict((oc) =>
      oc.column("position").doUpdateSet((eb) => ({
        label: eb.ref("excluded.label"),
        value: eb.ref("excluded.value"),
        change: eb.ref("excluded.change"),
      })),
    )
    .execute();

  await db
    .insertInto("activity")
    .values(activity)
    .onConflict((oc) =>
      oc.column("id").doUpdateSet((eb) => ({
        at: eb.ref("excluded.at"),
        text: eb.ref("excluded.text"),
      })),
    )
    .execute();

  await db
    .insertInto("week")
    .values(week)
    .onConflict((oc) =>
      oc.column("day").doUpdateSet((eb) => ({ jobs: eb.ref("excluded.jobs") })),
    )
    .execute();
};
