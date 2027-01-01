// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ManagementClient,
  ManagementError,
} from "../../lib/management-client.server";
import type { UserPage } from "../../lib/users";
import { fakeFgaStore, type FakeFgaStore } from "../../../testing/fga";
import { GET, POST } from "./route";

const management = vi.hoisted(() => ({
  searchUsers: vi.fn(),
  findUsersByEmail: vi.fn(),
  createUser: vi.fn(),
  createPasswordTicket: vi.fn(),
}));
const fga = vi.hoisted(() => ({ store: undefined as unknown }));

vi.mock("../../lib/management.server", () => ({
  management: management as unknown as ManagementClient,
}));
vi.mock("../../lib/auth.server", () => ({ auth: { signOutUrl: undefined } }));
vi.mock("../../lib/fga.server", async () => ({
  ...(await import("../../../testing/fga")).fgaFor(["alice@example.com"]),
  tuples: () => (fga.store as FakeFgaStore).clients,
}));

const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
};

function invite(body: string) {
  return POST(
    new Request("https://access.example/api/users", {
      method: "POST",
      headers: {
        Origin: "https://access.example",
        "Content-Type": "application/json",
        [userHeader]: encodeURIComponent(JSON.stringify(alice)),
      },
      body,
    }),
    { params: Promise.resolve({}) },
  );
}

const administrator = (email: string) => ({
  user: `user:${email}`,
  relation: "administrator",
  object: "platform:poc",
});

let store: FakeFgaStore;

beforeEach(() => {
  store = fakeFgaStore();
  fga.store = store;
  management.searchUsers.mockReset();
  management.findUsersByEmail.mockReset().mockResolvedValue([]);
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

function get(search: string) {
  return GET(
    new Request(`https://access.example/api/users${search}`, {
      headers: { [userHeader]: encodeURIComponent(JSON.stringify(alice)) },
    }),
    { params: Promise.resolve({}) },
  );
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

    expect(page).toMatchObject({ page: 1, pages: 1, total: 0, users: [] });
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

describe("GET /api/users's Administrator badges", () => {
  it("marks each User FGA says is an Administrator, by email in any case", async () => {
    store.tuples.push(administrator("user2@example.com"));
    management.searchUsers.mockResolvedValue({
      total: 2,
      users: [
        { user_id: "auth0|1", name: "User 1", email: "user1@example.com" },
        { user_id: "auth0|2", name: "User 2", email: "User2@Example.com" },
      ],
    });

    const page = await list("");

    expect(page.users.map((user) => user.administrator)).toEqual([false, true]);
    expect(page.emails).toEqual([]);
    expect(store.reads).toEqual([
      {
        tuple: { relation: "administrator", object: "platform:poc" },
        consistency: "HIGHER_CONSISTENCY",
      },
    ]);
  });

  it("answers 503 when FGA doesn't answer", async () => {
    searchOver(3);
    store.refuse = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await get("")).status).toBe(503);
    expect(error).toHaveBeenCalledWith("FGA is unavailable", expect.any(Error));
  });
});

/**
 * Auth0's Users, as `findUsersByEmail` finds them by email, in any case.
 */
function usersByEmail(
  ...users: { user_id: string; name?: string; email: string }[]
) {
  management.findUsersByEmail.mockImplementation(async (email: string) =>
    users.filter((user) => user.email.toLowerCase() === email.toLowerCase()),
  );
}

const padded = (n: number) => String(n).padStart(2, "0");

describe("GET /api/users?administrators=1", () => {
  it("lists the Users whose emails FGA holds as Administrators, by name, then the emails with no User", async () => {
    store.tuples.push(
      administrator("zed@example.com"),
      administrator("ops@example.com"),
      administrator("ada@example.com"),
      administrator("ann@example.com"),
    );
    usersByEmail(
      { user_id: "auth0|zed", name: "Zed Zane", email: "zed@example.com" },
      { user_id: "auth0|ada", name: "Ada Lovelace", email: "Ada@Example.com" },
      { user_id: "auth0|ann", email: "ann@example.com" },
    );

    const page = await list("?administrators=1");

    expect(page.users.map((user) => [user.id, user.administrator])).toEqual([
      ["auth0|ada", true],
      ["auth0|ann", true],
      ["auth0|zed", true],
    ]);
    expect(page.emails).toEqual(["ops@example.com"]);
    expect(page).toMatchObject({
      page: 1,
      pages: 1,
      total: 4,
      canManageAdministrators: true,
    });
    expect(management.searchUsers).not.toHaveBeenCalled();
    expect(store.reads[0]).toEqual({
      tuple: { relation: "administrator", object: "platform:poc" },
      consistency: "HIGHER_CONSISTENCY",
    });
  });

  it("reads every page of FGA's tuples", async () => {
    for (let n = 1; n <= 60; n += 1) {
      store.tuples.push(administrator(`admin${padded(n)}@example.com`));
    }

    const page = await list("?administrators=1&size=100");

    expect(page.emails).toHaveLength(60);
  });

  it("searches names and emails, in any case", async () => {
    store.tuples.push(
      administrator("ada@example.com"),
      administrator("bob@example.com"),
      administrator("ops@lovelace.org"),
    );
    usersByEmail(
      { user_id: "auth0|ada", name: "Ada Lovelace", email: "ada@example.com" },
      { user_id: "auth0|bob", name: "Bob Baker", email: "bob@example.com" },
    );

    const page = await list("?administrators=1&q=LOVE");

    expect(page.names).toEqual(["Ada Lovelace"]);
    expect(page.emails).toEqual(["ops@lovelace.org"]);
  });

  it("pages the Users, then the emails with no User, size to a page", async () => {
    for (let n = 1; n <= 12; n += 1) {
      store.tuples.push(administrator(`user${padded(n)}@example.com`));
    }
    usersByEmail(
      ...Array.from({ length: 8 }, (_, n) => ({
        user_id: `auth0|${n + 1}`,
        name: `User ${padded(n + 1)}`,
        email: `user${padded(n + 1)}@example.com`,
      })),
    );

    const first = await list("?administrators=1&size=5");
    const second = await list("?administrators=1&size=5&page=2");
    const past = await list("?administrators=1&size=5&page=9");

    expect(first).toMatchObject({ page: 1, pages: 3, emails: [] });
    expect(first.names).toEqual([
      "User 01",
      "User 02",
      "User 03",
      "User 04",
      "User 05",
    ]);
    expect(second.names).toEqual(["User 06", "User 07", "User 08"]);
    expect(second.emails).toEqual(["user09@example.com", "user10@example.com"]);
    expect(past).toMatchObject({
      page: 3,
      pages: 3,
      total: 12,
      users: [],
      emails: ["user11@example.com", "user12@example.com"],
    });
  });

  it("gives one empty page when there are no Administrators", async () => {
    const page = await list("?administrators=1&page=3");

    expect(page).toMatchObject({ page: 1, pages: 1, users: [], emails: [] });
  });

  it("answers 503 when FGA doesn't answer", async () => {
    store.refuse = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await get("?administrators=1")).status).toBe(503);
    expect(error).toHaveBeenCalledWith("FGA is unavailable", expect.any(Error));
  });
});
