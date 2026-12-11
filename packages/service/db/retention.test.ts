// @vitest-environment node
import { roleConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  deleteExpiredPageViews,
  erasePageViews,
  handler,
} from "./retention.ts";
import type { DB } from "./types.ts";

const app = await testDb<DB>();
const retention = await testDb<DB>({ role: "service_retention" });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const now = new Date("2027-04-01T12:00:00.000Z");
const daysBefore = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

async function pageView(
  id: string,
  {
    sid = "sid-retention",
    received = now,
    userSub = "auth0|bob",
    impersonatorSub = null,
  }: {
    sid?: string;
    received?: Date;
    userSub?: string;
    impersonatorSub?: string | null;
  } = {},
) {
  await app
    .insertInto("pageViews")
    .values({
      id,
      revision: 1,
      sid,
      userSub,
      impersonatorSub,
      app: "worker",
      location: "/workers",
      title: "Workers",
      via: "open",
      tab: "tab-1",
      time: received,
      received,
    })
    .execute();
}

async function ids(sid: string) {
  const rows = await app
    .selectFrom("pageViews")
    .select("id")
    .where("sid", "=", sid)
    .orderBy("id")
    .execute();
  return rows.map(({ id }) => id);
}

describe("deleteExpiredPageViews", () => {
  it("deletes Page views received more than 90 days ago, and leaves newer ones alone", async () => {
    const sid = "sid-expiry";
    await pageView("expiry-1-old", { sid, received: daysBefore(400) });
    await pageView("expiry-2-just-over", {
      sid,
      received: new Date(daysBefore(90).getTime() - 1000),
    });
    await pageView("expiry-3-exactly", { sid, received: daysBefore(90) });
    await pageView("expiry-4-recent", { sid, received: daysBefore(89) });
    await pageView("expiry-5-now", { sid, received: now });

    expect(await deleteExpiredPageViews(retention, now)).toBe(2);

    expect(await ids(sid)).toEqual([
      "expiry-3-exactly",
      "expiry-4-recent",
      "expiry-5-now",
    ]);
  });
});

describe("ServiceRetention's handler", () => {
  it("deletes expired Page views as `ServiceRetentionDatabase` gives service_retention", async () => {
    const {
      rows: [{ database }],
    } = await sql<{
      database: string;
    }>`select current_database() as database`.execute(app);
    process.env.SST_RESOURCE_ServiceRetentionDatabase = JSON.stringify({
      ...roleConnection("service_retention", database),
      ssl: false,
    });
    const sid = "sid-handler";
    await pageView("handler-1-old", {
      sid,
      received: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
    });
    await pageView("handler-2-new", { sid, received: new Date() });

    expect(await handler()).toEqual({ deleted: 1 });

    expect(await ids(sid)).toEqual(["handler-2-new"]);
  });

  const entry = { since: "2026-12-10T09:00:00Z" };

  it.each([
    ["Service's entry", "app", { apps: { service: entry } }],
    ["the suite's entry", "suite", { suite: entry }],
  ])("skips its run under %s, deleting nothing", async (_, name, value) => {
    const {
      rows: [{ database }],
    } = await sql<{
      database: string;
    }>`select current_database() as database`.execute(app);
    process.env.SST_RESOURCE_ServiceRetentionDatabase = JSON.stringify({
      ...roleConnection("service_retention", database),
      ssl: false,
    });
    const sid = `sid-paused-${name}`;
    await pageView(`paused-${name}`, {
      sid,
      received: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
    });
    // A new container, reading the switch afresh.
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
    vi.resetModules();
    vi.spyOn(console, "log").mockImplementation(() => {});
    const paused = await import("./retention.ts");

    expect(await paused.handler()).toEqual({ deleted: 0 });

    expect(await ids(sid)).toEqual([`paused-${name}`]);
  });
});

describe("erasePageViews", () => {
  it("deletes every Page view by the User or impersonating them, and nothing else", async () => {
    const sid = "sid-erasure";
    await pageView("erase-1-by", { sid, userSub: "auth0|erased" });
    await pageView("erase-2-impersonating", {
      sid,
      userSub: "auth0|carol",
      impersonatorSub: "auth0|erased",
    });
    await pageView("erase-3-impersonated", {
      sid,
      userSub: "auth0|erased",
      impersonatorSub: "auth0|dave",
    });
    await pageView("erase-4-someone-else", { sid, userSub: "auth0|carol" });
    await pageView("erase-5-impersonated-by-someone-else", {
      sid,
      userSub: "auth0|carol",
      impersonatorSub: "auth0|dave",
    });

    expect(await erasePageViews(retention, "auth0|erased")).toBe(3);

    expect(await ids(sid)).toEqual([
      "erase-4-someone-else",
      "erase-5-impersonated-by-someone-else",
    ]);
  });

  it("refuses a blank sub, deleting nothing", async () => {
    const sid = "sid-erasure-blank";
    await pageView("blank-1", { sid, userSub: "auth0|carol" });

    await expect(erasePageViews(retention, "  ")).rejects.toThrow(/sub/);

    expect(await ids(sid)).toEqual(["blank-1"]);
  });
});
