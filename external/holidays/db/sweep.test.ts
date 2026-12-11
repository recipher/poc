// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { detailSchemas } from "@poc/events";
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

import { createHolidaysData } from "../app/data/holidays.server.ts";
import { fakeBus } from "../app/test/fake-bus.ts";
import type { DB } from "./types.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

let bus: Awaited<ReturnType<typeof fakeBus>>;

/**
 * `HolidaysOutboxSweep`'s links, `HolidaysDatabase` pointed at this file's
 * copy and the platform's `Bus`, and EventBridge at a fake endpoint.
 */
beforeAll(async () => {
  bus = await fakeBus();
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  Object.assign(process.env, {
    SST_RESOURCE_HolidaysDatabase: JSON.stringify({
      ...appConnection("holidays", database),
      ssl: false,
    }),
    SST_RESOURCE_Bus: JSON.stringify({
      name: "poc-qa-Bus",
      arn: "arn:aws:events:eu-west-2:123456789012:event-bus/poc-qa-Bus",
    }),
  });
});

afterAll(() => bus.close());

beforeEach(async () => {
  bus.entries = [];
  bus.status = 200;
  await sql`truncate holidays, history, country_years, outbox`.execute(owner);
});

const outboxIds = () => db.selectFrom("outbox").select("id").execute();

/**
 * Adds a Holiday to the United Kingdom's 2026 with no publisher, so its
 * Country-year's snapshot stays in the outbox for the sweep.
 */
function leftInTheOutbox(name: string) {
  return createHolidaysData(db, {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  }).addHoliday("GB", 2026, { name, date: "2026-12-25", observed: null });
}

describe("HolidaysOutboxSweep", () => {
  it("puts what the drains left on the platform's Bus, in @poc/events' shape, and empties the outbox", async () => {
    await leftInTheOutbox("Christmas Day");
    const { handler } = await import("./sweep.ts");

    await handler();

    expect(
      bus.entries.map(({ EventBusName, Source, DetailType, Detail }) => ({
        EventBusName,
        Source,
        DetailType,
        detail: detailSchemas["Holidays changed"].schema.parse(
          JSON.parse(Detail),
        ),
      })),
    ).toEqual([
      {
        EventBusName: "poc-qa-Bus",
        Source: "poc.holidays",
        DetailType: "Holidays changed",
        detail: expect.objectContaining({
          country: "GB",
          year: 2026,
          version: 1,
          holidays: [
            { name: "Christmas Day", date: "2026-12-25", regions: [] },
          ],
        }),
      },
    ]);
    expect(await outboxIds()).toEqual([]);
  });

  it("leaves a put the Bus refuses in the outbox, and fails the run", async () => {
    await leftInTheOutbox("Boxing Day");
    const { handler } = await import("./sweep.ts");
    bus.status = 500;

    await expect(handler()).rejects.toThrow();

    expect(await outboxIds()).toHaveLength(1);
    bus.status = 200;
    await handler();
    expect(await outboxIds()).toEqual([]);
  });
});

describe("HolidaysOutboxSweep under Maintenance", () => {
  const since = "2026-12-10T09:00:00Z";

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /**
   * `HolidaysOutboxSweep`'s handler, loaded afresh with the Maintenance
   * switch (ADR 0048) at `value`, as a new Lambda container would read it.
   */
  async function sweep(value: object) {
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
    vi.resetModules();
    return (await import("./sweep.ts")).handler;
  }

  it.each([
    ["Holidays' entry", { apps: { holidays: { since } } }],
    ["the suite's entry", { suite: { since } }],
  ])(
    "skips its run under %s, publishing nothing and keeping the outbox",
    async (_, value) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      await leftInTheOutbox("New Year's Day");

      await (
        await sweep(value)
      )();

      expect(bus.entries).toEqual([]);
      expect(await outboxIds()).toHaveLength(1);
    },
  );

  it("runs while only another App is under Maintenance", async () => {
    await leftInTheOutbox("Easter Monday");

    await (
      await sweep({ apps: { account: { since } } })
    )();

    expect(bus.entries).toHaveLength(1);
    expect(await outboxIds()).toEqual([]);
  });
});
