import { vi } from "vitest";

import {
  type Invitation,
  pageOf,
  sizeOf,
  type UserDetails,
} from "../app/lib/users";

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

/**
 * Access's API (`/api/users*`), over `users`, as the browser's `fetch`.
 * The list searches names and emails, pages them `?size=` to a page (10
 * unless it says), and gives the last page for one past the end, as the
 * API does, though without Auth0's limit of 1000. `refuse` makes every
 * request answer with a refusal instead, `hold` keeps answers back until
 * it's released, to see what shows meanwhile, and `requests` records each
 * one.
 */
export function fakeApi(users: UserDetails[]) {
  const all = [...users];
  let refusal: { status: number; error: string } | undefined;
  let held: Promise<void> | undefined;
  const state = {
    requests: [] as { method: string; path: string; body?: unknown }[],
    refuse(status: number, error: string) {
      refusal = { status, error };
    },
    /** Holds every answer back until the function it gives is called. */
    hold() {
      let release = () => {};
      held = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        held = undefined;
        release();
      };
    },
  };

  async function answer(path: string, init?: RequestInit) {
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    state.requests.push({ method, path, body });
    await held;
    if (refusal) {
      return Response.json(
        { error: refusal.error },
        { status: refusal.status },
      );
    }

    const url = new URL(path, "https://access.test");
    if (url.pathname === "/api/users" && method === "GET") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const size = sizeOf(url.searchParams.get("size"));
      const found = all.filter((user) =>
        `${user.name} ${user.email}`.toLowerCase().includes(q),
      );
      const pages = Math.max(1, Math.ceil(found.length / size));
      const page = Math.min(pageOf(url.searchParams.get("page")), pages);
      return Response.json({
        users: found.slice((page - 1) * size, page * size),
        page,
        pages,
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
      all.push(user);
      return Response.json({
        user,
        link: "https://tenant.test/reset?ticket=1",
      } satisfies Invitation);
    }

    const id = decodeURIComponent(url.pathname.replace("/api/users/", ""));
    const index = all.findIndex((user) => user.id === id);
    if (index === -1) {
      return Response.json({ error: "No such User" }, { status: 404 });
    }
    if (method === "PATCH") all[index] = { ...all[index], ...body };
    return Response.json(all[index]);
  }

  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => answer(input, init)),
  );
  return state;
}
