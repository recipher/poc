import { newId } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import type { AccountEvent } from "../index.ts";
import {
  addToOutbox,
  memoryPublisher,
  sweepHandler,
  unlessPaused,
} from "./index.ts";

const db = await testDb<FixtureDatabase>();
const {
  rows: [{ database }],
} = await sql<{
  database: string;
}>`select current_database() as database`.execute(db);
const connection = () => appConnection("events", database);

const by = { id: "system", name: "System", email: "" };

function event(): AccountEvent {
  return {
    source: "poc.account",
    detailType: "Account restored",
    detail: {
      id: newId(),
      by,
      account: {
        id: "01KH00000000000000000000A1",
        name: "Acme Construction",
        owner: "Priya Shah",
        country: "GB",
        plan: "Team",
        status: "Active",
        customerSince: "2021-03-14",
        seats: 3,
        archived: false,
        version: 4,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the outbox sweep", () => {
  it("publishes whatever earlier drains left in the outbox", async () => {
    const left = [event(), event()];
    for (const each of left) await addToOutbox(db, each);
    const publisher = memoryPublisher();

    await sweepHandler({ connection, publisher })();

    expect(publisher.published).toEqual(left);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("skips its run while its App is paused, leaving the outbox's rows to wait", async () => {
    const waiting = event();
    await addToOutbox(db, waiting);
    const publisher = memoryPublisher();
    vi.spyOn(console, "log").mockImplementation(() => {});

    await sweepHandler({
      connection,
      publisher,
      paused: async () => true,
    })();

    expect(publisher.published).toEqual([]);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([
      { id: waiting.detail.id },
    ]);

    await sweepHandler({
      connection,
      publisher,
      paused: async () => false,
    })();

    expect(publisher.published).toEqual([waiting]);
  });

  it("fails when it can't publish, so the failed run shows", async () => {
    const stuck = event();
    await addToOutbox(db, stuck);

    await expect(
      sweepHandler({
        connection,
        publisher: memoryPublisher({ throws: new Error("no network") }),
      })(),
    ).rejects.toThrow("no network");

    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([
      { id: stuck.detail.id },
    ]);
  });
});

describe("a sweep that stands down while its App is paused", () => {
  it("skips its run, logged, while paused, and runs otherwise", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const run = vi.fn(async () => {});

    await unlessPaused(async () => true, run)();

    expect(run).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/under Maintenance/),
    );

    await unlessPaused(async () => false, run)();

    expect(run).toHaveBeenCalledOnce();
  });

  it("fails as its run fails", async () => {
    await expect(
      unlessPaused(
        async () => false,
        async () => {
          throw new Error("no network");
        },
      )(),
    ).rejects.toThrow("no network");
  });
});
