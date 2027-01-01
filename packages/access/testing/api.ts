import { vi } from "vitest";

import {
  type SignIn,
  type SignInPage,
  signInPageSize,
} from "../app/lib/sign-ins";
import {
  administratorsOf,
  type BlockAnswer,
  type ConnectionsAnswer,
  type Invitation,
  type ListedUser,
  pageOf,
  type Permissions,
  sizeOf,
  type UserDetails,
  type UserPage,
} from "../app/lib/users";

export function somePermissions(
  overrides: Partial<Permissions> = {},
): Permissions {
  return {
    administrator: false,
    canManageAdministrators: true,
    owns: { workers: [], accounts: [] },
    operationsTeams: [],
    ...overrides,
  };
}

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

let signInsMade = 0;

export function aSignIn(overrides: Partial<SignIn> = {}): SignIn {
  return {
    id: `log-${++signInsMade}`,
    at: "2026-12-01T14:05:00.000Z",
    succeeded: true,
    reason: null,
    app: "Shell",
    ip: "203.0.113.7",
    place: "Leeds, United Kingdom",
    browser: "Chrome 131.0.0 / Mac OS 10.15.7",
    ...overrides,
  };
}

function pageIn<T>(items: T[], asked: string | null, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(pageOf(asked), pages);
  const shown = items.slice((page - 1) * size, page * size);
  return { items: shown, page, pages, total: items.length };
}

export function fakeApi(
  users: UserDetails[],
  {
    signIns = {},
    permissions = {},
    administrators = [],
    canManageAdministrators = true,
    connectionsLeft = false,
  }: {
    signIns?: Record<string, SignIn[]>;
    permissions?: Record<string, Permissions>;
    administrators?: string[];
    canManageAdministrators?: boolean;
    connectionsLeft?: boolean;
  } = {},
) {
  const all = [...users];
  const granted = { ...permissions };
  const admins = new Set(administrators.map((email) => email.toLowerCase()));
  const isAdministrator = (email: string) => admins.has(email.toLowerCase());
  let remainingConnections = connectionsLeft;
  let refusal: { status: number; error: string; pathname?: string } | undefined;
  let held: { until: Promise<void>; pathname?: string } | undefined;
  const state = {
    requests: [] as { method: string; path: string; body?: unknown }[],
    refuse(status: number, error: string, pathname?: string) {
      refusal = { status, error, pathname };
    },
    hold(pathname?: string) {
      let release = () => {};
      const until = new Promise<void>((resolve) => {
        release = resolve;
      });
      held = { until, pathname };
      return () => {
        held = undefined;
        release();
      };
    },
  };

  const appliesTo = (
    planned: { pathname?: string } | undefined,
    pathname: string,
  ) => planned && (!planned.pathname || planned.pathname === pathname);

  async function answer(path: string, init?: RequestInit) {
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    state.requests.push({ method, path, body });
    const url = new URL(path, "https://access.test");
    if (appliesTo(held, url.pathname)) await held?.until;
    if (refusal && appliesTo(refusal, url.pathname)) {
      return Response.json(
        { error: refusal.error },
        { status: refusal.status },
      );
    }

    if (url.pathname === "/api/users" && method === "GET") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const size = sizeOf(url.searchParams.get("size"));
      const onlyAdministrators = administratorsOf(
        url.searchParams.get("administrators"),
      );
      const listed: ListedUser[] = all
        .map((user) => ({
          ...user,
          administrator: isAdministrator(user.email),
        }))
        .filter((user) => !onlyAdministrators || user.administrator);
      const userless = onlyAdministrators
        ? [...admins].filter(
            (email) => !all.some((user) => user.email.toLowerCase() === email),
          )
        : [];
      const found = [
        ...listed.filter((user) =>
          `${user.name} ${user.email}`.toLowerCase().includes(q),
        ),
        ...userless.filter((email) => email.includes(q)),
      ];
      const { items, page, pages, total } = pageIn(
        found,
        url.searchParams.get("page"),
        size,
      );
      return Response.json({
        users: items.filter((item) => typeof item !== "string"),
        emails: items.filter((item) => typeof item === "string"),
        page,
        pages,
        total,
        ...(onlyAdministrators ? { canManageAdministrators } : {}),
      } satisfies UserPage);
    }
    const removing = /^\/api\/administrators\/([^/]+)$/.exec(url.pathname);
    if (removing && method === "DELETE") {
      admins.delete(decodeURIComponent(removing[1]!).toLowerCase());
      return new Response(null, { status: 204 });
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

    const [, segment, tab] =
      /^\/api\/users\/([^/]+)(?:\/(sign-ins|permissions|connections))?$/.exec(
        url.pathname,
      ) ?? [undefined, ""];
    const id = decodeURIComponent(segment);
    const index = all.findIndex((user) => user.id === id);
    if (index === -1) {
      return Response.json({ error: "No such User" }, { status: 404 });
    }
    if (tab === "connections") {
      if (!all[index].blocked) {
        return Response.json(
          { error: "They’re no longer blocked." },
          { status: 409 },
        );
      }
      if (method === "GET") {
        return Response.json({
          remaining: remainingConnections,
        } satisfies ConnectionsAnswer);
      }
      if (method === "DELETE") {
        remainingConnections = false;
        return new Response(null, { status: 204 });
      }
    }
    if (tab === "permissions") {
      const now = (granted[id] ??= somePermissions());
      if (method === "PATCH") now.administrator = body.administrator;
      return Response.json({ ...now } satisfies Permissions);
    }
    if (tab) {
      const { items, page, pages, total } = pageIn(
        signIns[id] ?? [],
        url.searchParams.get("page"),
        signInPageSize,
      );
      return Response.json({
        signIns: items,
        page,
        pages,
        total,
      } satisfies SignInPage);
    }
    if (method === "PATCH") all[index] = { ...all[index], ...body };
    return Response.json({
      ...all[index],
      ...(method === "PATCH" &&
        body.blocked &&
        connectionsLeft && { connectionsLeft: true }),
    } satisfies BlockAnswer);
  }

  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => answer(input, init)),
  );
  return state;
}
