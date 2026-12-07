import { describe, expect, it } from "vitest";

import { subscriberHash, subscriberId } from "./server";

// HMAC-SHA256 of "ada@example.com" with the key "test-secret-key", hex.
const adaHash =
  "fcf81086654c41c2aeafcb91aa38ccc8da0d699fe686bd40e13556b30822e798";

describe("subscriberHash", () => {
  it("is the HMAC of the email with the environment's secret key", () => {
    expect(subscriberHash("ada@example.com", "test-secret-key")).toBe(adaHash);
  });

  it("lowercases and trims the email first, as Novu's subscriber id is", () => {
    expect(subscriberHash("  Ada@Example.COM ", "test-secret-key")).toBe(
      adaHash,
    );
  });

  it("differs for another key", () => {
    expect(subscriberHash("ada@example.com", "another-key")).not.toBe(adaHash);
  });
});

describe("subscriberId", () => {
  it("is the email, trimmed and lowercased", () => {
    expect(subscriberId("  Ada@Example.COM ")).toBe("ada@example.com");
  });
});
