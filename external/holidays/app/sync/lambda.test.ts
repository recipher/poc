// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { DB } from "../../db/types.ts";
import { fakeBus } from "../test/fake-bus.ts";
import { startSync } from "./sync.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

// Each test runs a whole Sync: one transaction per Country, about 250 of
// them, around a second alone and several times that while other suites
// share the machine and its Postgres.
vi.setConfig({ testTimeout: 20_000 });

// What the Lambda is linked to: the test database, a made-up key and Bus.
vi.mock("sst", () => ({
  Resource: {
    Bus: { name: "poc-test-Bus", arn: "arn:aws:events:::event-bus/test" },
    HolidayApiKey: { value: "test-key-0000" },
  },
}));
vi.mock("../lib/db.server.ts", () => ({ holidaysDb: () => db }));

const { handler } = await import("./lambda.ts");

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

let bus: Awaited<ReturnType<typeof fakeBus>>;

beforeAll(async () => {
  bus = await fakeBus();
});

afterAll(() => bus.close());

beforeEach(async () => {
  bus.entries = [];
  bus.status = 200;
  bus.onPut = undefined;
  await sql`truncate holidays, history, regions, syncs, country_years, outbox`.execute(
    owner,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Stands in for HolidayAPI: `countries` lists the Countries it answers
 * for, with no Regions, and `holidays` answers each `/holidays` call.
 */
function stubHolidayApi({
  countries = [] as string[],
  holidays = () => Response.json({ status: 200, holidays: [] }),
  status = 200,
}: {
  countries?: string[];
  holidays?: () => Response;
  status?: number;
} = {}) {
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(input);
    if (status !== 200) {
      return Response.json({ status, error: "No." }, { status });
    }
    if (url.pathname.endsWith("/countries")) {
      return Response.json({
        status: 200,
        countries: countries.map((code) => ({ code, subdivisions: [] })),
      });
    }
    return holidays();
  });
}

/** Starts a Sync of `year` by Alice, and runs it in the Lambda. */
async function runLambda(year = 2027) {
  const id = (await startSync(db, { year, by: alice }))!;
  await handler({ id });
  return id;
}

/** The Bus's entries of `detailType`, with each one's `Detail` parsed. */
const announced = (detailType = "Sync finished") =>
  bus.entries
    .filter(({ DetailType }) => DetailType === detailType)
    .map(({ Detail, ...entry }) => ({
      ...entry,
      detail: JSON.parse(Detail) as Record<string, unknown>,
    }));

describe("Sync's Lambda", () => {
  it("announces Sync finished on the Bus once, from poc.holidays, with the run's id and who started it", async () => {
    stubHolidayApi();

    const id = await runLambda(2027);

    expect(announced()).toEqual([
      {
        EventBusName: "poc-test-Bus",
        Source: "poc.holidays",
        DetailType: "Sync finished",
        detail: expect.objectContaining({
          id,
          by: alice,
          year: 2027,
          outcome: "finished",
        }),
      },
    ]);
  });

  it("announces a Sync that finished with failures, with its failed Countries", async () => {
    stubHolidayApi({
      countries: ["FR"],
      holidays: () =>
        Response.json({ status: 500, error: "Oops." }, { status: 500 }),
    });

    await runLambda();

    expect(announced()).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          outcome: "finished-with-failures",
          countries: expect.objectContaining({ failed: 1 }),
        }),
      }),
    ]);
  });

  it("announces a failed Sync with its reason", async () => {
    stubHolidayApi({ status: 402 });

    await runLambda();

    expect(announced()).toEqual([
      expect.objectContaining({
        detail: expect.objectContaining({
          outcome: "failed",
          reason: "licence",
        }),
      }),
    ]);
  });

  it("announces only once the run's outcome is committed", async () => {
    stubHolidayApi();
    const outcomes: (string | null)[] = [];
    bus.onPut = async () => {
      const run = await db
        .selectFrom("syncs")
        .select("outcome")
        .executeTakeFirstOrThrow();
      outcomes.push(run.outcome);
    };

    await runLambda();

    expect(outcomes.length).toBeGreaterThan(0);
    expect(new Set(outcomes)).toEqual(new Set(["finished"]));
  });

  it("publishes each Country-year the run announced", async () => {
    stubHolidayApi();

    await runLambda(2027);

    // Every Country, none of them listed: each is empty.
    expect(announced("Holidays changed")).toHaveLength(249);
    expect(announced("Holidays changed")).toContainEqual({
      EventBusName: "poc-test-Bus",
      Source: "poc.holidays",
      DetailType: "Holidays changed",
      detail: {
        id: expect.any(String),
        country: "GB",
        year: 2027,
        version: 1,
        holidays: [],
      },
    });
    expect(await db.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("logs Events the Bus refuses, leaving them in the outbox, and still finishes the run", async () => {
    stubHolidayApi();
    bus.status = 500;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const id = await runLambda();

    expect(error).toHaveBeenCalledWith(
      `Sync ${id}'s Events weren't all published; the sweep will publish the rest.`,
      expect.anything(),
    );
    expect(await db.selectFrom("outbox").selectAll().execute()).toHaveLength(
      250,
    );
    const run = await db
      .selectFrom("syncs")
      .select("outcome")
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(run.outcome).toBe("finished");
  });
});
