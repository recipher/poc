import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { DeleteTableCommand, GetItemCommand } from "@aws-sdk/client-dynamodb";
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
  type CountKind,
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

    expect(count).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      "calls",
    );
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

    expect(logged).toContainEqual({
      event: "request_uncounted",
      error: expect.any(String),
    });
    expect(logged).toContainEqual({
      event: "call_uncounted",
      error: expect.any(String),
    });
    expect(outcomes(logged)).toEqual(["result"]);
    stop?.();
  });
});

/** A bare authenticated MCP request, defaulting to an External agent's `initialize`. */
const mcpRequest = (
  token: string,
  body: Record<string, unknown> = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "0.0.0" },
    },
  },
): RequestInit => ({
  method: "POST",
  headers: {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${token}`,
  },
  body: JSON.stringify(body),
});

describe("a User's 121st authenticated request in a minute", () => {
  it("returns 429 with Retry-After and logs request_over_limit, and works again next minute", async () => {
    const { auth0, fga, apps, request, logged } = await frontDoor({
      countCall,
    });
    const token = await auth0.token();

    const first120 = await Promise.all(
      Array.from({ length: 120 }, () => request("/mcp", mcpRequest(token))),
    );
    for (const response of first120) {
      expect(response.status).toBe(200);
    }

    const over = await request("/mcp", mcpRequest(token));
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("50");
    expect(await over.text()).toMatch(/120/);

    vi.setSystemTime(minute + 59_500);
    const almostNext = await request("/mcp", mcpRequest(token));
    expect(almostNext.status).toBe(429);
    expect(almostNext.headers.get("retry-after")).toBe("1");

    expect(logged).toEqual([
      { event: "request_over_limit", sub: "auth0|alice", agent: "claude" },
      { event: "request_over_limit", sub: "auth0|alice", agent: "claude" },
    ]);
    expect(JSON.stringify(logged)).not.toContain(token);
    expect(fga.asked).toEqual([]);
    expect(auth0.swaps).toEqual([]);
    expect(apps.calls).toEqual([]);

    vi.setSystemTime(minute + 60_000);
    expect((await request("/mcp", mcpRequest(token))).status).toBe(200);
  });

  it("doesn't affect another User's requests", async () => {
    const { auth0, request } = await frontDoor({ countCall });
    const alices = await auth0.token();
    const bobs = await auth0.token({
      sub: "auth0|bob",
      [emailClaim]: "bob@example.com",
    });

    await Promise.all(
      Array.from({ length: 120 }, () => request("/mcp", mcpRequest(alices))),
    );

    expect((await request("/mcp", mcpRequest(alices))).status).toBe(429);
    expect((await request("/mcp", mcpRequest(bobs))).status).toBe(200);
  });

  it("counts listing Tools and refused calls, and stops a Tool call before the 60/min call counter", async () => {
    const counted: (CountKind | undefined)[] = [];
    const tracked: typeof countCall = async (sub, min, kind) => {
      counted.push(kind);
      return countCall(sub, min, kind);
    };
    const { auth0, fga, request, connect } = await frontDoor({
      countCall: tracked,
    });
    const token = await auth0.token();
    const { client } = await connect(token);
    const handshake = counted.length;

    // Fill the remaining slots up to 120 with listTools + 1 unlisted tool call.
    await Promise.all(
      Array.from({ length: 120 - handshake - 1 }, () => client.listTools()),
    );
    fga.listed = [];
    await findWorkers(client);

    // Re-list the User and send a 121st request (a Tool call): refused with 429
    // before the 60/min call counter runs.
    fga.listed = ["alice@example.com"];
    const callsBefore = counted.filter((kind) => kind === "calls").length;
    const over = await request(
      "/mcp",
      mcpRequest(token, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "worker_find_workers", arguments: {} },
      }),
    );

    expect(over.status).toBe(429);
    expect(callsBefore).toBe(0);
    expect(counted.filter((kind) => kind === "calls")).toHaveLength(0);
    expect(counted.filter((kind) => kind === "requests")).toHaveLength(121);

    const row = await dynamo.send(
      new GetItemCommand({
        TableName: table,
        Key: {
          sub: { S: "auth0|alice" },
          minute: { N: String(Math.floor(minute / 60_000)) },
        },
      }),
    );
    expect(row.Item?.requests?.N).toBe("121");
    expect(row.Item?.calls).toBeUndefined();
    expect(row.Item?.expiresAt?.N).toBe(
      String((Math.floor(minute / 60_000) + 2) * 60),
    );
  });

  it("doesn't count unauthenticated, 503, metadata, or 404 requests", async () => {
    const count = vi.fn(async () => 1);
    const { auth0, request } = await frontDoor({ countCall: count });
    const token = await auth0.token();

    expect(
      (await request("/.well-known/oauth-protected-resource/mcp")).status,
    ).toBe(200);
    expect((await request("/nope")).status).toBe(404);
    expect((await request("/mcp", { method: "POST" })).status).toBe(401);
    expect(
      (
        await request("/mcp", {
          method: "POST",
          headers: { authorization: "Bearer nonsense" },
        })
      ).status,
    ).toBe(401);

    auth0.down = true;
    expect((await request("/mcp", mcpRequest(token))).status).toBe(503);

    expect(count).not.toHaveBeenCalled();
  });
});
