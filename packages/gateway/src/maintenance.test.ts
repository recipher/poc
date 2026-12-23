import type { Client } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MaintenanceSwitch } from "@poc/auth/maintenance";

import { timelyMaintenance } from "./maintenance.ts";
import { frontDoor, protocols } from "./testing.ts";

/** Past the 30 seconds a server keeps what the switch said. */
const switchKept = 31_000;

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

const call = (client: Client, name: string) =>
  client.callTool({ name, arguments: {} });

const shut = {
  isError: true,
  content: [
    {
      type: "text",
      text: "Everything is down for maintenance, so the call was refused and nothing was looked up. Try again later.",
    },
  ],
};
const result = { content: [{ text: expect.stringContaining('"total":1') }] };

describe.each(Object.keys(protocols) as (keyof typeof protocols)[])(
  "under the suite's Maintenance, in the %s protocol",
  (protocol) => {
    it("every call is refused in plain words, with no App, FGA or swap asked, until it ends", async () => {
      const door = await frontDoor();
      const { auth0, apps, fga, logged, maintenance } = door;
      maintenance.suite = { since: "2026-12-22T09:00:00Z" };
      const { client } = await door.connect(await auth0.token(), protocol);

      expect(await call(client, "worker_find_workers")).toMatchObject(shut);
      expect(await call(client, "no_such_tool")).toMatchObject(shut);

      expect([apps.lists, apps.calls, fga.asked, auth0.swaps]).toEqual([
        [],
        [],
        [],
        [],
      ]);
      expect(logged).toMatchObject([
        {
          event: "tool_call",
          app: "worker",
          tool: "find_workers",
          outcome: "suite_maintenance",
        },
        { event: "tool_call", outcome: "suite_maintenance" },
      ]);

      delete maintenance.suite;
      later(switchKept);
      expect(await call(client, "worker_find_workers")).toMatchObject(result);
    });
  },
);

describe("a switch that can't be read in time", () => {
  /** The switch as it's read, which never answers once `stalled`. */
  function switchThatStalls(maintenance: MaintenanceSwitch) {
    const reading = { stalled: false };
    const fetch = () =>
      reading.stalled
        ? new Promise<never>(() => {})
        : Promise.resolve(JSON.stringify(maintenance));
    return { reading, reader: timelyMaintenance({ fetch, waitMs: 20 }) };
  }

  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("shuts nothing where it was never read", async () => {
    const { reading, reader } = switchThatStalls({});
    reading.stalled = true;
    const { auth0, connect } = await frontDoor({ maintenance: reader });
    const { client } = await connect(await auth0.token());

    expect(await call(client, "worker_find_workers")).toMatchObject(result);
  });

  it("leaves shut what it last shut", async () => {
    const { reading, reader } = switchThatStalls({
      suite: { since: "2026-12-22T09:00:00Z" },
    });
    const { auth0, connect } = await frontDoor({ maintenance: reader });
    const { client } = await connect(await auth0.token());
    expect(await call(client, "worker_find_workers")).toMatchObject(shut);

    reading.stalled = true;
    later(switchKept);

    expect(await call(client, "worker_find_workers")).toMatchObject(shut);
  });
});

describe("the list of Tools under the suite's Maintenance", () => {
  it("is the one last known, however old, with nothing asked", async () => {
    const { auth0, apps, connect, maintenance } = await frontDoor();
    const { client } = await connect(await auth0.token());
    const before = await client.listTools();
    const asked = apps.lists.length;

    maintenance.suite = { since: "2026-12-22T09:00:00Z" };
    // Past the five minutes a list is kept, too.
    later(6 * 60_000);
    const { client: next } = await connect(await auth0.token({ jti: "next" }));

    expect((await next.listTools()).tools).toEqual(before.tools);
    expect(apps.lists).toHaveLength(asked);
    expect(auth0.swaps).toHaveLength(1);
  });

  it("is an error where none is known, not an empty list to be kept", async () => {
    const { auth0, apps, connect, maintenance } = await frontDoor();
    maintenance.suite = { since: "2026-12-22T09:00:00Z" };
    const { client } = await connect(await auth0.token());

    await expect(client.listTools()).rejects.toThrow("down for maintenance");
    expect([apps.lists, auth0.swaps]).toEqual([[], []]);
  });
});

describe("under one App's Maintenance", () => {
  it("its Tools say so, and the other Apps' keep working", async () => {
    const { auth0, apps, connect, logged, maintenance } = await frontDoor();
    maintenance.apps = { worker: { since: "2026-12-22T09:00:00Z" } };
    // As the App answers for itself.
    apps.answer("worker", { kind: "maintenance" });
    const { client } = await connect(await auth0.token());

    expect(await call(client, "worker_find_workers")).toMatchObject({
      isError: true,
      content: [{ text: "Worker is down for maintenance." }],
    });
    expect(await call(client, "account_find_accounts")).toMatchObject(result);
    expect(logged.filter(({ event }) => event === "tool_call")).toMatchObject([
      { app: "worker", outcome: "maintenance" },
      { app: "account", outcome: "result" },
    ]);
  });
});
