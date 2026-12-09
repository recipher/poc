// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ManagementClient,
  ManagementError,
} from "../../lib/management-client.server";
import type { UserPage } from "../../lib/users";
import { GET, POST } from "./route";

const management = vi.hoisted(() => ({
  searchUsers: vi.fn(),
  createUser: vi.fn(),
  createPasswordTicket: vi.fn(),
}));

vi.mock("../../lib/management.server", () => ({
  management: management as unknown as ManagementClient,
}));
vi.mock("../../lib/auth.server", () => ({ auth: { signOutUrl: undefined } }));
vi.mock("../../lib/fga.server", async () =>
  (await import("../../../testing/fga")).fgaFor(["alice@example.com"]),
);

const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
  roles: [],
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
  management.searchUsers.mockReset();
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

/** `GET /api/users` from alice, with `search` as its query. */
async function list(search: string) {
  const response = await GET(
    new Request(`https://access.example/api/users${search}`, {
      headers: { [userHeader]: encodeURIComponent(JSON.stringify(alice)) },
    }),
    { params: Promise.resolve({}) },
  );
  expect(response.status).toBe(200);
  const page = (await response.json()) as UserPage;
  return { ...page, names: page.users.map((user) => user.name) };
}

/**
 * The Management API's search over `total` Users, `User 1` to `User <total>`,
 * paged as Auth0 pages it: zero-based, refusing a page that runs past the
 * first 1000.
 */
function searchOver(total: number) {
  management.searchUsers.mockImplementation(
    async ({ page, perPage }: { page: number; perPage: number }) => {
      if (page * perPage + perPage > 1000) {
        throw new ManagementError(
          400,
          "You can only page through the first 1000 records.",
        );
      }
      const start = page * perPage;
      const users = Array.from(
        { length: Math.max(0, Math.min(perPage, total - start)) },
        (_, n) => ({
          user_id: `auth0|${start + n + 1}`,
          name: `User ${start + n + 1}`,
        }),
      );
      return { start, limit: perPage, length: users.length, total, users };
    },
  );
}

describe("GET /api/users", () => {
  it("gives the first page, 10 to a page, and how many pages there are", async () => {
    searchOver(25);

    const page = await list("");

    expect(page.page).toBe(1);
    expect(page.pages).toBe(3);
    expect(page.names).toEqual(
      Array.from({ length: 10 }, (_, n) => `User ${n + 1}`),
    );
  });

  it("searches for what the address asks", async () => {
    searchOver(3);

    await list("?q=ada");

    expect(management.searchUsers).toHaveBeenCalledWith(
      expect.objectContaining({ search: "ada" }),
    );
  });

  it("gives the page asked for", async () => {
    searchOver(25);

    const page = await list("?page=2");

    expect(page.page).toBe(2);
    expect(page.names[0]).toBe("User 11");
  });

  it("gives as many to a page as the size asks", async () => {
    searchOver(25);

    const page = await list("?size=20&page=2");

    expect(page.pages).toBe(2);
    expect(page.names).toEqual([
      "User 21",
      "User 22",
      "User 23",
      "User 24",
      "User 25",
    ]);
  });

  it("gives the last page for one past the end", async () => {
    searchOver(25);

    const page = await list("?page=9");

    expect(page.page).toBe(3);
    expect(page.names).toEqual([
      "User 21",
      "User 22",
      "User 23",
      "User 24",
      "User 25",
    ]);
  });

  it("gives one empty page when nothing matches", async () => {
    searchOver(0);

    const page = await list("?page=4");

    expect(page).toMatchObject({ page: 1, pages: 1, users: [] });
  });

  it("stops at the last page Auth0 will give of a search past its first 1000", async () => {
    searchOver(5000);

    const page = await list("?size=30&page=50");

    // 33 pages of 30 reach the 990th User: a 34th would run past the 1000th.
    expect(page.pages).toBe(33);
    expect(page.page).toBe(33);
    expect(page.names[0]).toBe("User 961");
  });
});
