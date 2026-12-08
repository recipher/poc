import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { AccountEvent, HolidaysEvent } from "../index.ts";
import { eventBridgePublisher, PublishError } from "./index.ts";

/** What the fake endpoint received: each PutEvents request's entries. */
let requests: { target: string; entries: Record<string, string>[] }[] = [];
/** How the fake endpoint answers each entry, by its position. */
let answer: (index: number) => object = () => ({ EventId: "e" });
let status = 200;
/** Whether the fake endpoint holds each request without answering. */
let hangs = false;

let server: Server;

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (hangs) return;
      const { Entries } = JSON.parse(body) as {
        Entries: Record<string, string>[];
      };
      requests.push({
        target: String(request.headers["x-amz-target"]),
        entries: Entries,
      });
      const entries = Entries.map((_, index) => answer(index));
      response.writeHead(status, {
        "content-type": "application/x-amz-json-1.1",
      });
      response.end(
        JSON.stringify(
          status === 200
            ? {
                FailedEntryCount: entries.filter(
                  (entry) => "ErrorCode" in entry,
                ).length,
                Entries: entries,
              }
            : { __type: "InternalException", message: "down" },
        ),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  Object.assign(process.env, {
    AWS_ENDPOINT_URL_EVENTBRIDGE: `http://localhost:${port}`,
    AWS_REGION: "eu-west-2",
    AWS_ACCESS_KEY_ID: "test",
    AWS_SECRET_ACCESS_KEY: "test",
  });
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  requests = [];
  answer = () => ({ EventId: "e" });
  status = 200;
  hangs = false;
});

const by = { id: "auth0|alice", name: "Alice Admin", email: "alice@x.test" };

function event(id: string): AccountEvent {
  return {
    source: "poc.account",
    detailType: "Account added",
    detail: {
      id,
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
        version: 1,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  };
}

const events = [
  event("01KH00000000000000000000E1"),
  event("01KH00000000000000000000E2"),
  event("01KH00000000000000000000E3"),
];

describe("the EventBridge publisher", () => {
  it("puts each Event on the Bus as one entry", async () => {
    await eventBridgePublisher(() => "poc-qa-Bus").publish(events);

    expect(requests).toHaveLength(1);
    expect(requests[0].target).toBe("AWSEvents.PutEvents");
    expect(requests[0].entries).toEqual(
      events.map((event) => ({
        EventBusName: "poc-qa-Bus",
        Source: "poc.account",
        DetailType: "Account added",
        Detail: JSON.stringify(event.detail),
      })),
    );
  });

  it("puts Holidays' Sync finished on the Bus", async () => {
    const syncFinished: HolidaysEvent = {
      source: "poc.holidays",
      detailType: "Sync finished",
      detail: {
        id: "01KH00000000000000000000S1",
        by,
        year: 2027,
        outcome: "failed",
        counts: { added: 0, updated: 0, dropped: 0, kept: 0 },
        countries: { done: 40, failed: 0, total: 230 },
        reason: "licence",
      },
    };

    await eventBridgePublisher(() => "poc-qa-Bus").publish([syncFinished]);

    expect(requests[0].entries).toEqual([
      {
        EventBusName: "poc-qa-Bus",
        Source: "poc.holidays",
        DetailType: "Sync finished",
        Detail: JSON.stringify(syncFinished.detail),
      },
    ]);
  });

  it("names the entries PutEvents refused, though it answered 200", async () => {
    answer = (index) =>
      index === 1
        ? { ErrorCode: "InternalFailure", ErrorMessage: "try again" }
        : { EventId: `e${index}` };

    const publishing = eventBridgePublisher(() => "poc-qa-Bus").publish(events);

    await expect(publishing).rejects.toBeInstanceOf(PublishError);
    await expect(publishing).rejects.toMatchObject({
      refused: ["01KH00000000000000000000E2"],
      message: expect.stringContaining("InternalFailure: try again"),
    });
  });

  it("fails whole when PutEvents fails", async () => {
    status = 500;

    const publishing = eventBridgePublisher(() => "poc-qa-Bus").publish(events);

    await expect(publishing).rejects.toThrow();
    await expect(publishing).rejects.not.toBeInstanceOf(PublishError);
  });

  it("gives up on PutEvents once its signal aborts", async () => {
    hangs = true;
    const controller = new AbortController();

    const started = Date.now();
    const publishing = eventBridgePublisher(() => "poc-qa-Bus").publish(
      events,
      { signal: controller.signal },
    );
    setTimeout(() => controller.abort(), 50);

    await expect(publishing).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("fails without calling PutEvents when there's no Bus", async () => {
    const publishing = eventBridgePublisher(() => {
      throw new Error("Bus is not linked");
    }).publish(events);

    await expect(publishing).rejects.toThrow("Bus is not linked");
    expect(requests).toEqual([]);
  });
});
