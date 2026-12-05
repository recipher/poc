// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ManagementClient,
  ManagementError,
} from "../../lib/management-client.server";
import { POST } from "./route";

const management = vi.hoisted(() => ({
  createUser: vi.fn(),
  createPasswordTicket: vi.fn(),
}));

vi.mock("../../lib/management.server", () => ({
  management: management as unknown as ManagementClient,
}));
vi.mock("../../lib/auth.server", () => ({ auth: { signOutUrl: undefined } }));

const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
  roles: ["administrator"],
};

/** `POST /api/users` from alice, an Administrator, with `body` as it is. */
function invite(body: string) {
  return POST(
    new Request("https://access.example/api/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [userHeader]: encodeURIComponent(JSON.stringify(alice)),
      },
      body,
    }),
    { params: Promise.resolve({}) },
  );
}

beforeEach(() => {
  management.createUser.mockReset().mockImplementation(async (invitee) => ({
    user_id: "auth0|new",
    ...invitee,
  }));
  management.createPasswordTicket
    .mockReset()
    .mockResolvedValue("https://tenant.example/lo/reset?ticket=t#");
});

describe("POST /api/users", () => {
  it("invites someone by their email and name, trimmed, answering with the User and the link", async () => {
    const response = await invite(
      JSON.stringify({ email: " ada@example.com ", name: " Ada Lovelace " }),
    );

    expect(response.status).toBe(201);
    expect(management.createUser).toHaveBeenCalledWith({
      email: "ada@example.com",
      name: "Ada Lovelace",
    });
    expect(management.createPasswordTicket).toHaveBeenCalledWith("auth0|new");
    expect(await response.json()).toMatchObject({
      user: { id: "auth0|new", email: "ada@example.com", name: "Ada Lovelace" },
      link: "https://tenant.example/lo/reset?ticket=t#",
    });
  });

  it.each([
    ["no JSON", "not json"],
    ["no object", JSON.stringify("ada@example.com")],
    ["no email", JSON.stringify({ name: "Ada" })],
    ["no name", JSON.stringify({ email: "ada@example.com" })],
    ["a blank name", JSON.stringify({ email: "ada@example.com", name: "  " })],
    ["an email without @", JSON.stringify({ email: "ada", name: "Ada" })],
    [
      "an email with a space",
      JSON.stringify({ email: "ada lovelace@example.com", name: "Ada" }),
    ],
    ["a name that isn't text", JSON.stringify({ email: "a@b", name: 42 })],
  ])("refuses %s with a 400, creating nobody", async (_case, body) => {
    const response = await invite(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "An invite needs an email and a name.",
    });
    expect(management.createUser).not.toHaveBeenCalled();
  });

  it("answers 409 for an email a User has already, asking for no link", async () => {
    management.createUser.mockRejectedValue(
      new ManagementError(409, "The user already exists.", "auth0_idp_error"),
    );

    const response = await invite(
      JSON.stringify({ email: "bob@example.com", name: "Bob" }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "A User with that email already exists.",
    });
    expect(management.createPasswordTicket).not.toHaveBeenCalled();
  });
});
