// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { ManagementUser } from "../../lib/management-client.server";
import { toUserDetails } from "./details";

function user(fields: Partial<ManagementUser>): ManagementUser {
  return { user_id: "auth0|a", email: "ada@example.com", ...fields };
}

describe("toUserDetails", () => {
  it("keeps a name", () => {
    expect(toUserDetails(user({ name: "Ada Lovelace" })).name).toBe(
      "Ada Lovelace",
    );
  });

  it("has no name for one that's just the email, as Auth0 gives without one", () => {
    expect(toUserDetails(user({ name: "ada@example.com" })).name).toBe("");
  });

  it("has no name without one", () => {
    expect(toUserDetails(user({})).name).toBe("");
  });
});
