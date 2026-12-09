// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { fakeBus } from "../test/fake-bus.ts";
import { startSync } from "./sync.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

// Each test runs a whole Sync: one transaction per Country, about 250 of
// them, around a second alone and several times that while other suites
// share the machine and its Postgres.
vi.setConfig({ testTimeout: 20_000 });

// A Bus the server could find, were it ever to announce on it.
vi.mock("sst", () => ({
  Resource: {
    Bus: { name: "poc-test-Bus", arn: "arn:aws:events:::event-bus/test" },
    HolidaysSync: { name: "poc-test-HolidaysSync" },
  },
}));
vi.mock("../lib/db.server.ts", () => ({ holidaysDb: () => db }));
// The fake source without its delay, so the run finishes at once.
vi.mock("./fake-source.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("./fake-source.ts")>();
  return {
    ...original,
    fakeSource: (options: Parameters<typeof original.fakeSource>[0]) =>
      original.fakeSource({ ...options, delay: 0 }),
  };
});

const { launchSync } = await import("./launch.server.ts");

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

let bus: Awaited<ReturnType<typeof fakeBus>>;

beforeAll(async () => {
  bus = await fakeBus();
  await sql`truncate holidays, history, regions, syncs`.execute(owner);
});

afterAll(() => {
  vi.unstubAllEnvs();
  return bus.close();
});

describe("launching a Sync in Isolation", () => {
  it("runs it in the server on the fake source, and announces nothing", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    const id = (await startSync(db, { year: 2026, by: alice }))!;

    await launchSync(id);

    await vi.waitFor(
      async () => {
        const run = await db
          .selectFrom("syncs")
          .select("outcome")
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        expect(run.outcome).toBe("finished");
      },
      { timeout: 15_000, interval: 50 },
    );
    expect(bus.entries).toEqual([]);
  });
});
