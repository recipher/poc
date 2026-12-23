import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import type { Client } from "@modelcontextprotocol/client";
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

import { emailClaim } from "@poc/auth/core/email-claim";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";

import {
  createCallsTable,
  dynamoCallCounter,
  dynamoClient,
} from "./call-counter.ts";
import { frontDoor } from "./testing.ts";

const table = `gateway-test-${crypto.randomUUID()}`;
const dynamo = dynamoClient(DYNAMODB_ENDPOINT);
// Sixty writes at once to DynamoDB Local can outlast production's 1 s wait
// when the machine is busy; an aborted count runs uncounted and leaves the
// 61st call under the limit. The wait itself is tested below.
const countCall = dynamoCallCounter({ client: dynamo, table, waitMs: 10_000 });

beforeAll(() => createCallsTable(dynamo, table));
afterAll(async () => {
  await dynamo.send(new DeleteTableCommand({ TableName: table }));
  dynamo.destroy();
});

let minute = Date.parse("2027-01-04T09:00:00Z");
beforeEach(() => {
  // A minute no other test has called in, ten seconds in.
  minute += 60 * 60_000;
  vi.useFakeTimers({ toFake: ["Date"], now: minute + 10_000 });
});
afterEach(() => vi.useRealTimers());

const findWorkers = (client: Client) =>
  client.callTool({ name: "worker_find_workers", arguments: {} });

/** Calls `times` times over, giving every answer. */
const callTimes = (client: Client, times: number) =>
  Promise.all(Array.from({ length: times }, () => findWorkers(client)));

const refused = (seconds: string) => ({
  isError: true,
  content: [
    {
      type: "text",
      text: `This User has made the 60 calls allowed in a minute, so the call was refused and nothing was looked up. Try again in ${seconds}.`,
    },
  ],
});
const result = { content: [{ text: expect.stringContaining('"total":1') }] };

const outcomes = (logged: Awaited<ReturnType<typeof frontDoor>>["logged"]) =>
  logged.flatMap((line) => (line.event === "tool_call" ? [line.outcome] : []));

describe("a User's 61st call in a minute", () => {
  it("is refused, saying when to try again, and calls work again then", async () => {
    const { auth0, apps, connect, logged } = await frontDoor({ countCall });
    const { client } = await connect(await auth0.token());

    for (const answer of await callTimes(client, 60)) {
      expect(answer).toMatchObject(result);
    }
    expect(await findWorkers(client)).toMatchObject(refused("50 seconds"));
    vi.setSystemTime(minute + 59_500);
    expect(await findWorkers(client)).toMatchObject(refused("1 second"));

    expect(apps.calls).toHaveLength(60);
    expect(outcomes(logged).slice(60)).toEqual(["over_limit", "over_limit"]);

    vi.setSystemTime(minute + 60_000);
    expect(await findWorkers(client)).toMatchObject(result);
  });

  it("is refused before a swap, whichever of the gateway's servers has it", async () => {
    const one = await frontDoor({ countCall });
    const other = await frontDoor({ countCall });
    const { client } = await one.connect(await one.auth0.token());
    await callTimes(client, 60);

    const { client: next } = await other.connect(await other.auth0.token());

    expect(await findWorkers(next)).toMatchObject(refused("50 seconds"));
    expect(other.auth0.swaps).toEqual([]);
    expect(other.apps.calls).toEqual([]);
  });

  it("doesn't affect another User's", async () => {
    const { auth0, connect, fga } = await frontDoor({ countCall });
    const bob = { sub: "auth0|bob", email: "bob@example.com" };
    fga.listed.push(bob.email);
    const alices = await connect(await auth0.token());
    const bobs = await connect(
      await auth0.token({ sub: bob.sub, [emailClaim]: bob.email }),
    );

    await callTimes(alices.client, 61);

    expect(await findWorkers(alices.client)).toMatchObject(
      refused("50 seconds"),
    );
    expect(await findWorkers(bobs.client)).toMatchObject(result);
  });
});

describe("what doesn't count towards the limit", () => {
  it("is listing Tools, which works past it too", async () => {
    const { auth0, connect } = await frontDoor({ countCall });
    const { client } = await connect(await auth0.token());

    for (let i = 0; i < 5; i++) await client.listTools();
    for (const answer of await callTimes(client, 60)) {
      expect(answer).toMatchObject(result);
    }
    await callTimes(client, 1);

    expect((await client.listTools()).tools).toHaveLength(3);
  });

  it("is a call by a User who may not use External agents, or under Maintenance", async () => {
    const count = vi.fn(async () => 1);
    const { auth0, connect, fga, maintenance } = await frontDoor({
      countCall: count,
    });
    const { client } = await connect(await auth0.token());

    fga.listed = [];
    await findWorkers(client);
    maintenance.suite = { since: "2026-12-22T09:00:00Z" };
    vi.setSystemTime(Date.now() + 31_000);
    await findWorkers(client);

    expect(count).not.toHaveBeenCalled();
  });
});

describe("a call that couldn't be counted", () => {
  it.each<[string, () => Promise<{ endpoint: string; stop?: () => void }>]>([
    [
      "the table can't be reached",
      async () => ({ endpoint: "http://localhost:1" }),
    ],
    [
      "the table never answers",
      async () => {
        const server = createServer(() => {});
        await new Promise<void>((resolve) => server.listen(0, resolve));
        const { port } = server.address() as AddressInfo;
        return {
          endpoint: `http://localhost:${port}`,
          stop: () => {
            server.close();
            server.closeAllConnections();
          },
        };
      },
    ],
  ])("runs all the same, and the log says so: %s", async (_, broken) => {
    const { endpoint, stop } = await broken();
    const { auth0, connect, logged } = await frontDoor({
      countCall: dynamoCallCounter({
        client: dynamoClient(endpoint),
        table,
        waitMs: 100,
      }),
    });
    const { client } = await connect(await auth0.token());

    expect(await findWorkers(client)).toMatchObject(result);

    expect(logged[0]).toEqual({
      event: "call_uncounted",
      error: expect.any(String),
    });
    expect(outcomes(logged)).toEqual(["result"]);
    stop?.();
  });
});
