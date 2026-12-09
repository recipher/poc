// @vitest-environment node
import { FgaUnavailable } from "@poc/fga";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mayUseAccess } from "./gate.server";

/** Each User's FGA, by email. */
const askers = vi.hoisted(() => new Map<string, FakeAsker>());

vi.mock("./fga.server", () => ({
  fga: { asker: (email: string) => askers.get(email) },
}));

// An Administrator by FGA's tuple alone, with no role in the Session.
const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
  roles: [],
};
// A role in the Session counts for nothing.
const bob = {
  id: "bob",
  name: "Bob Okafor",
  email: "bob@example.com",
  roles: ["administrator"],
};

beforeEach(() => {
  askers.set(alice.email, fakeAsker({ "app:access": ["can_view"] }));
  askers.set(bob.email, fakeAsker({ "app:worker": ["can_view"] }));
});

describe("mayUseAccess", () => {
  it("admits a User FGA says can view Access", async () => {
    expect(await mayUseAccess(alice)).toBe(true);
  });

  it("refuses a User FGA says can't, whatever their roles", async () => {
    expect(await mayUseAccess(bob)).toBe(false);
  });

  it("refuses no User", async () => {
    expect(await mayUseAccess(undefined)).toBe(false);
  });

  it("throws FgaUnavailable when FGA doesn't answer, never a no", async () => {
    askers.get(alice.email)!.unavailable = true;

    await expect(mayUseAccess(alice)).rejects.toBeInstanceOf(FgaUnavailable);
  });
});
