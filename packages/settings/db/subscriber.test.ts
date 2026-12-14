// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { handler } from "./subscriber.ts";

// SQS, through which a handed-back batch is put back on its queue, isn't
// here: a client that records what it's sent stands in.
const sqs = vi.hoisted(() => {
  process.env.POC_EVENTS_QUEUE_URL =
    "https://sqs.eu-west-2.amazonaws.com/123456789012/SettingsEvents";
  return { sent: [] as unknown[] };
});
vi.mock("@aws-sdk/client-sqs", () => ({
  SendMessageCommand: class {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  },
  SQSClient: class {
    async send(command: { input: unknown }) {
      sqs.sent.push(command.input);
      return {};
    }
  },
}));

const by = { id: "auth0|1", name: "Alice", email: "alice@example.com" };

/**
 * A batch of one SQS record, as `SettingsSubscriber` gets it from its
 * queue, carrying an EventBridge envelope around `detail`.
 */
function envelope(detailType: string, source: string, detail: unknown) {
  const event = {
    version: "0",
    id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
    "detail-type": detailType,
    source,
    account: "123456789012",
    time: "2026-12-05T10:00:01Z",
    region: "eu-west-2",
    resources: [],
    detail,
  };
  return {
    Records: [
      {
        messageId: "message-1",
        body: JSON.stringify(event),
      },
    ],
  };
}

describe("SettingsSubscriber", () => {
  it("drops an Email change requested on a stage without SettingsManagement or Novu, without throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      handler(
        envelope("Email change requested", "poc.account", {
          id: "01KH0000000000000000000EC1",
          record: { kind: "account", id: "01KH00000000000000000000A1" },
          oldEmail: "bob@example.com",
          newEmail: "robert@example.com",
          by,
        }),
      ),
    ).resolves.toEqual({ batchItemFailures: [] });
    expect(warn).toHaveBeenCalledWith(
      "Dropped Email change requested 01KH0000000000000000000EC1: Settings lacks what starting one needs",
    );
  });

  it("acknowledges a Worker announced, starting nothing", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      handler(
        envelope("Worker announced", "poc.worker", {
          id: "01KH0000000000000000000EW1",
          by,
          worker: {
            id: "01KH00000000000000000000W1",
            name: "Mia Novak",
            role: "Painter",
            location: "York",
            status: "Active",
            email: "mianovak@recipher.co.uk",
            country: "GB",
            startDate: "2026-02-02",
            accountId: null,
            payGroupId: null,
            archived: false,
            version: 4,
            updatedAt: "2026-12-05T10:00:00.000Z",
            updatedBy: by,
          },
        }),
      ),
    ).resolves.toEqual({ batchItemFailures: [] });
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('"Worker announced" from poc.worker'),
    );
    log.mockRestore();
  });

  it("acknowledges a detail-type it doesn't know yet", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      handler(envelope("Something new", "poc.account", {})),
    ).resolves.toEqual({ batchItemFailures: [] });
    expect(warn).toHaveBeenCalledWith(
      'Acknowledged an Event with an unknown detail-type, "Something new", from poc.account',
    );
  });
});

describe("SettingsSubscriber under Maintenance", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /**
   * `SettingsSubscriber`'s handler, loaded afresh, as a new container
   * would, with `POC_MAINTENANCE` set to `maintenance`.
   */
  async function subscriber(maintenance: object) {
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
    vi.resetModules();
    const { handler } = await import("./subscriber.ts");
    return handler;
  }

  const since = "2026-12-10T09:00:00Z";
  const somethingNew = envelope("Something new", "poc.account", {});

  it.each([
    ["Settings", { apps: { settings: { since } } }],
    ["the suite", { suite: { since } }],
  ])(
    "hands the batch back, taking none of it, while %s is under Maintenance",
    async (_, maintenance) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const handler = await subscriber(maintenance);

      await expect(handler(somethingNew)).resolves.toEqual({
        batchItemFailures: [],
      });
      // Put back on its queue, 15 minutes off, rather than failed.
      expect(sqs.sent.at(-1)).toMatchObject({
        QueueUrl:
          "https://sqs.eu-west-2.amazonaws.com/123456789012/SettingsEvents",
        DelaySeconds: 900,
      });
    },
  );

  it("takes the batch while only another App is under Maintenance", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = await subscriber({ apps: { account: { since } } });

    await expect(handler(somethingNew)).resolves.toEqual({
      batchItemFailures: [],
    });
    expect(warn).toHaveBeenCalledWith(
      'Acknowledged an Event with an unknown detail-type, "Something new", from poc.account',
    );
  });
});
