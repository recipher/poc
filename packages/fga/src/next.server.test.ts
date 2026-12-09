import { describe, expect, it, vi } from "vitest";

import { type CheckClient, FgaUnavailable } from "./asker.ts";
import { nextFga } from "./next.server.ts";

/** An SDK client granting `can_view` on `app:access` to alice alone. */
function client(): CheckClient & { users: string[] } {
  const users: string[] = [];
  return {
    users,
    async check({ user, relation, object }) {
      users.push(user);
      return {
        allowed:
          user === "user:alice@example.com" &&
          relation === "can_view" &&
          object === "app:access",
      };
    },
    async batchCheck() {
      return { result: [] };
    },
    async listObjects() {
      return { objects: [] };
    },
  };
}

describe("nextFga", () => {
  it("gives an asker that asks as the request's User", async () => {
    const sdk = client();
    const fga = nextFga(sdk);

    expect(
      await fga.asker("Alice@Example.com").check("app:access", "can_view"),
    ).toBe(true);
    expect(
      await fga.asker("bob@example.com").check("app:access", "can_view"),
    ).toBe(false);
    expect(sdk.users).toContain("user:alice@example.com");
    expect(sdk.users).toContain("user:bob@example.com");
  });

  it("without a client, answers every question with FgaUnavailable, never a no", async () => {
    const log = vi.fn();
    const asker = nextFga(undefined, { log }).asker("alice@example.com");

    await expect(asker.check("app:access", "can_view")).rejects.toBeInstanceOf(
      FgaUnavailable,
    );
    await expect(asker.can("app:access", ["can_view"])).rejects.toBeInstanceOf(
      FgaUnavailable,
    );
    await expect(asker.visibleApps()).rejects.toBeInstanceOf(FgaUnavailable);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("alice");
  });
});
