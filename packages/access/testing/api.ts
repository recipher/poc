import { vi } from "vitest";

import type { Invitation, UserDetails } from "../app/lib/users";

/** A User as the API gives them, with `overrides`. */
export function aUser(overrides: Partial<UserDetails> = {}): UserDetails {
  return {
    id: "auth0|alice",
    name: "Alice Archer",
    email: "alice@example.com",
    emailVerified: true,
    blocked: false,
    created: "2026-01-02T09:30:00.000Z",
    lastSignIn: "2026-12-01T14:05:00.000Z",
    signInCount: 3,
    ...overrides,
  };
}

/** How many Users a page of the list has, as the API's. */
const pageSize = 20;

/**
 * Access's API (`/api/users*`), over `users`, as the browser's `fetch`.
 * The list searches names and emails; `refuse` makes every request answer
 * with a refusal instead, `hold` keeps answers back until it's released,
 * to see what shows meanwhile, and `requests` records each one.
 */
export function fakeApi(users: UserDetails[]) {
  const state = {
    users: [...users],
    requests: [] as { method: string; path: string; body?: unknown }[],
    refusal: undefined as { status: number; error: string } | undefined,
    refuse(status: number, error: string) {
      state.refusal = { status, error };
    },
    held: undefined as Promise<void> | undefined,
    /** Holds every answer back until the function it gives is called. */
    hold() {
      let release = () => {};
      state.held = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        state.held = undefined;
        release();
      };
    },
  };

  async function answer(path: string, init?: RequestInit) {
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    state.requests.push({ method, path, body });
    await state.held;
    if (state.refusal) {
      return Response.json(
        { error: state.refusal.error },
        { status: state.refusal.status },
      );
    }

    const url = new URL(path, "https://access.test");
    if (url.pathname === "/api/users" && method === "GET") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const page = Number(url.searchParams.get("page") ?? 1);
      const found = state.users.filter((user) =>
        `${user.name} ${user.email}`.toLowerCase().includes(q),
      );
      return Response.json({
        users: found.slice((page - 1) * pageSize, page * pageSize),
        page,
        pages: Math.max(1, Math.ceil(found.length / pageSize)),
      });
    }
    if (url.pathname === "/api/users" && method === "POST") {
      const user = aUser({
        id: "auth0|new",
        ...body,
        emailVerified: false,
        lastSignIn: null,
        signInCount: 0,
      });
      state.users.push(user);
      return Response.json({
        user,
        link: "https://tenant.test/reset?ticket=1",
      } satisfies Invitation);
    }

    const id = decodeURIComponent(url.pathname.replace("/api/users/", ""));
    const index = state.users.findIndex((user) => user.id === id);
    if (index === -1) {
      return Response.json({ error: "No such User" }, { status: 404 });
    }
    if (method === "PATCH")
      state.users[index] = { ...state.users[index], ...body };
    return Response.json(state.users[index]);
  }

  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => answer(input, init)),
  );
  return state;
}
