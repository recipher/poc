// @vitest-environment node
import { describe, expect, it } from "vitest";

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
