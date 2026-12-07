import { describe, expect, it, vi } from "vitest";

import {
  notificationsSettingsFor,
  subscriberHash,
  subscriberId,
} from "./server";

const resource = vi.hoisted((): Record<string, unknown> => ({}));
vi.mock("sst", () => ({ Resource: resource }));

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

describe("notificationsSettingsFor", () => {
  it("opens the User's Notifications with the Novu link's settings", () => {
    resource.Novu = {
      secretKey: "test-secret-key",
      applicationIdentifier: "app-id",
      apiUrl: "http://localhost:3000",
      socketUrl: "ws://localhost:3002",
    };
    expect(notificationsSettingsFor("Ada@Example.com")).toEqual({
      subscriberId: "ada@example.com",
      subscriberHash: adaHash,
      applicationIdentifier: "app-id",
      apiUrl: "http://localhost:3000",
      socketUrl: "ws://localhost:3002",
    });
  });

  it("is undefined on a stage without the Novu link", () => {
    delete resource.Novu;
    expect(notificationsSettingsFor("ada@example.com")).toBeUndefined();
  });
});
