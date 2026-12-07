// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeNovu } from "../testing/novu.ts";
import { deleteSubscribers } from "./subscribers.ts";

const environment = { apiUrl: "http://novu.test", secretKey: "sk_test" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("deleteSubscribers", () => {
  it("deletes each subscriber, by lowercased email, with their Notifications", async () => {
    const novu = fakeNovu(environment);
    novu.subscribers.add("alice@example.com");
    novu.subscribers.add("bob@example.com");
    novu.subscribers.add("carol@example.com");

    await deleteSubscribers(environment, [
      "Alice@example.com",
      "bob@example.com",
    ]);

    expect([...novu.subscribers]).toEqual(["carol@example.com"]);
  });

  it("passes over a subscriber Novu doesn't have", async () => {
    const novu = fakeNovu(environment);

    await deleteSubscribers(environment, ["alice@example.com"]);

    expect(novu.requests).toEqual([
      "DELETE /v2/subscribers/alice%40example.com",
    ]);
  });

  it("throws on any other refusal", async () => {
    const novu = fakeNovu(environment);
    novu.refuseNext(401);

    await expect(
      deleteSubscribers(environment, ["alice@example.com"]),
    ).rejects.toThrow("401");
  });
});
