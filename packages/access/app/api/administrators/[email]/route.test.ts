// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ManagementClient } from "../../../lib/management-client.server";
import { selfAdministratorRefusal } from "../../../lib/users";
import { fakeFgaStore, type FakeFgaStore } from "../../../../testing/fga";
import { DELETE } from "./route";

const fga = vi.hoisted(() => ({ store: undefined as unknown }));

vi.mock("../../../lib/management.server", () => ({
  management: {} as ManagementClient,
}));
vi.mock("../../../lib/auth.server", () => ({
  auth: { signOutUrl: undefined },
}));
// Alice and Carol may use Access; only Alice may manage Administrators.
vi.mock("../../../lib/fga.server", async () => {
  const { fgaFor } = await import("../../../../testing/fga");
  return {
    ...fgaFor(["alice@example.com", "carol@example.com"], {
      managers: ["alice@example.com"],
    }),
    tuples: () => (fga.store as FakeFgaStore).clients,
  };
});

const alice = {
  id: "auth0|alice",
  name: "Alice Chen",
  email: "alice@example.com",
};
const carol = {
  id: "auth0|carol",
  name: "Carol",
  email: "carol@example.com",
};

const administrator = (email: string) => ({
  user: `user:${email}`,
  relation: "administrator",
  object: "platform:poc",
});

let store: FakeFgaStore;

beforeEach(() => {
  store = fakeFgaStore([
    administrator("alice@example.com"),
    administrator("ops@example.com"),
  ]);
  fga.store = store;
});

/** `DELETE /api/administrators/<email>`, as `as`. */
function remove(email: string, as: typeof alice = alice) {
  return DELETE(
    new Request(
      `https://access.example/api/administrators/${encodeURIComponent(email)}`,
      {
        method: "DELETE",
        headers: {
          Origin: "https://access.example",
          [userHeader]: encodeURIComponent(JSON.stringify(as)),
        },
      },
    ),
    { params: Promise.resolve({ email }) },
  );
}

describe("DELETE /api/administrators/<email>", () => {
  it("removes the email as an Administrator, in any case", async () => {
    const response = await remove("Ops@Example.com");

    expect(response.status).toBe(204);
    expect(store.tuples).toEqual([administrator("alice@example.com")]);
  });

  it("is idempotent: an email that isn't one is left alone", async () => {
    const response = await remove("nobody@example.com");

    expect(response.status).toBe(204);
    expect(store.tuples).toHaveLength(2);
  });

  it("refuses yourself, in any case, with a 409", async () => {
    const response = await remove("alice@EXAMPLE.com");

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: selfAdministratorRefusal });
    expect(store.writes).toEqual([]);
  });

  it("refuses an Administrator who can't manage Administrators with a 403", async () => {
    const response = await remove("ops@example.com", carol);

    expect(response.status).toBe(403);
    expect(store.writes).toEqual([]);
  });

  it("answers 503 when FGA refuses", async () => {
    store.refuse = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await remove("ops@example.com")).status).toBe(503);
    expect(error).toHaveBeenCalledWith("FGA is unavailable", expect.any(Error));
  });
});
