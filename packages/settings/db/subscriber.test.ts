// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { handler } from "./subscriber.ts";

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
    Records: [{ messageId: "message-1", body: JSON.stringify(event) }],
  };
}

describe("SettingsSubscriber", () => {
  it("drops an Email change requested on a stage without SettingsManagement or Novu, without throwing", async () => {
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
  });

  it("acknowledges a detail-type it doesn't know yet", async () => {
    await expect(
      handler(envelope("Something new", "poc.account", {})),
    ).resolves.toEqual({ batchItemFailures: [] });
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
        batchItemFailures: [{ itemIdentifier: "message-1" }],
      });
    },
  );

  it("takes the batch while only another App is under Maintenance", async () => {
    const handler = await subscriber({ apps: { account: { since } } });

    await expect(handler(somethingNew)).resolves.toEqual({
      batchItemFailures: [],
    });
  });
});
