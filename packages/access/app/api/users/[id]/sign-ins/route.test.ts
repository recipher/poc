// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ManagementClient,
  ManagementError,
  type ManagementLog,
} from "../../../../lib/management-client.server";
import { GET } from "./route";

const management = vi.hoisted(() => ({
  getUser: vi.fn(),
  searchSignIns: vi.fn(),
}));

vi.mock("../../../../lib/management.server", () => ({
  management: management as unknown as ManagementClient,
}));
vi.mock("../../../../lib/auth.server", () => ({
  auth: { signOutUrl: undefined },
}));

const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
  roles: ["administrator"],
};
const bob = { id: "bob", name: "Bob", email: "bob@example.com", roles: [] };

/** `GET /api/users/<id>/sign-ins`, as `as`, alice unless given. */
function signInsOf(id: string, as = alice) {
  return GET(
    new Request(
      `https://access.example/api/users/${encodeURIComponent(id)}/sign-ins`,
      { headers: { [userHeader]: encodeURIComponent(JSON.stringify(as)) } },
    ),
    { params: Promise.resolve({ id }) },
  );
}

/** A log entry of `type`, with `fields`. */
function entry(type: string, fields: Partial<ManagementLog> = {}) {
  return {
    log_id: `${type}-1`,
    date: "2026-12-01T09:00:00.000Z",
    type,
    user_id: "auth0|ada",
    ...fields,
  } satisfies ManagementLog;
}

/** The Management API holding `logs` as Ada's Sign-ins. */
function holding(logs: ManagementLog[]) {
  management.searchSignIns.mockResolvedValue({
    start: 0,
    limit: 10,
    length: logs.length,
    total: logs.length,
    logs,
  });
}

beforeEach(() => {
  management.getUser
    .mockReset()
    .mockImplementation(async (id: string) => ({ user_id: id }));
  management.searchSignIns.mockReset();
  holding([]);
});

describe("GET /api/users/<id>/sign-ins", () => {
  it("is for Administrators only", async () => {
    const response = await signInsOf("auth0|ada", bob);

    expect(response.status).toBe(403);
    expect(management.searchSignIns).not.toHaveBeenCalled();
  });

  it("gives the User's first ten Sign-ins", async () => {
    const response = await signInsOf("auth0|ada");

    expect(response.status).toBe(200);
    expect(management.searchSignIns).toHaveBeenCalledWith({
      userId: "auth0|ada",
      page: 0,
      perPage: 10,
    });
  });

  it("gives when each happened and that it succeeded, with no reason", async () => {
    holding([
      entry("s", {
        date: "2026-12-02T10:30:00.000Z",
        description: "Successful login",
      }),
    ]);

    const response = await signInsOf("auth0|ada");

    expect(await response.json()).toEqual({
      signIns: [
        { at: "2026-12-02T10:30:00.000Z", succeeded: true, reason: null },
      ],
    });
  });

  it("gives Auth0's reason for each that failed", async () => {
    holding([
      entry("fp", { description: "Wrong email or password." }),
      entry("f", { description: "user is blocked" }),
      entry("limit_sul"),
    ]);

    const response = await signInsOf("auth0|ada");

    expect(await response.json()).toEqual({
      signIns: [
        {
          at: "2026-12-01T09:00:00.000Z",
          succeeded: false,
          reason: "Wrong email or password.",
        },
        {
          at: "2026-12-01T09:00:00.000Z",
          succeeded: false,
          reason: "user is blocked",
        },
        { at: "2026-12-01T09:00:00.000Z", succeeded: false, reason: null },
      ],
    });
  });

  it("answers 404 for an unknown User", async () => {
    management.getUser.mockRejectedValue(
      new ManagementError(404, "The user does not exist.", "inexistent_user"),
    );

    const response = await signInsOf("auth0|nobody");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: "The user does not exist.",
    });
  });
});
