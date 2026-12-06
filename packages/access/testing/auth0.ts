import { vi } from "vitest";

/** A User the fake tenant holds, with the password they were given. */
export interface TenantUser {
  user_id: string;
  email: string;
  name?: string;
  email_verified: boolean;
  password: string;
  connection: string;
  blocked?: boolean;
}

/**
 * A fake Auth0 tenant at `https://<domain>`, behind `fetch`: hands out
 * client-credentials tokens and keeps `users`, answering the Management
 * API's lookup by email (`GET /api/v2/users-by-email`) and create (`POST
 * /api/v2/users`, a 409 for an email it holds) from them.
 *
 * `refuseNext(status, method?)` answers the next Management API call (with
 * `method`, if given) with that status instead, as Auth0 does when
 * rate-limiting (429) or failing. `requests` records each Management API
 * call as `METHOD path`.
 * `creating` runs just before a create is applied, to add a User
 * concurrently. Call `vi.unstubAllGlobals()` after each test.
 */
export function fakeAuth0Tenant({
  domain,
  users = [],
}: {
  domain: string;
  users?: TenantUser[];
}) {
  const base = `https://${domain}`;
  const refusals: { status: number; method?: string }[] = [];
  const state = {
    users: [...users],
    requests: [] as string[],
    creating: undefined as (() => void) | undefined,
    refuseNext(status: number, method?: "GET" | "POST") {
      refusals.push({ status, method });
    },
  };

  function holding(email: string) {
    return state.users.filter(
      (user) => user.email.toLowerCase() === email.toLowerCase(),
    );
  }

  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== base) throw new Error(`Unexpected ${request.url}`);

      if (url.pathname === "/oauth/token") {
        return Response.json({ access_token: "token", expires_in: 86_400 });
      }
      if (request.headers.get("Authorization") !== "Bearer token") {
        return Response.json({ message: "Invalid token" }, { status: 401 });
      }

      state.requests.push(`${request.method} ${url.pathname}`);
      const index = refusals.findIndex(
        ({ method }) => !method || method === request.method,
      );
      if (index >= 0) {
        const [{ status: refusal }] = refusals.splice(index, 1);
        return Response.json(
          { statusCode: refusal, message: `Refused with ${refusal}` },
          { status: refusal },
        );
      }

      if (
        request.method === "GET" &&
        url.pathname === "/api/v2/users-by-email"
      ) {
        return Response.json(
          holding(url.searchParams.get("email") ?? "").map(
            // The Management API never returns a password.
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            ({ password, ...user }) => user,
          ),
        );
      }

      if (request.method === "POST" && url.pathname === "/api/v2/users") {
        const body = (await request.json()) as Omit<TenantUser, "user_id">;
        state.creating?.();
        state.creating = undefined;
        if (holding(body.email).length > 0) {
          return Response.json(
            { statusCode: 409, message: "The user already exists." },
            { status: 409 },
          );
        }
        const user = {
          ...body,
          user_id: `auth0|${state.users.length + 1}`,
        };
        state.users.push(user);
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { password, ...created } = user;
        return Response.json(created, { status: 201 });
      }

      return Response.json({ message: "Not found" }, { status: 404 });
    }),
  );

  return state;
}
