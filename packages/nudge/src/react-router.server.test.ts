// @vitest-environment node
import { fakeAuth0 } from "@poc/auth/core/fake-auth0";
import type { SignOutRecord } from "@poc/auth/core/sign-out-record";
import { createAuth } from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { nudgeTokenLoader, type NudgeLinks } from "./react-router.server.ts";
import { verifyToken } from "./server/token.ts";

// The token route behind the App's auth middleware, as React Router runs a
// resource route: only a live Session gets a token.

const appUrl = "https://account.example";
const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };

const links: NudgeLinks = {
  realtime: { endpoint: "iot.example", authorizer: "poc-test-Authorizer" },
  nudges: { topicPrefix: "poc/test" },
  nudgesSecret: { secret: "a-stage-secret" },
};

async function setUp({ ended = false } = {}) {
  const auth0 = await fakeAuth0("auth.example");
  const record: SignOutRecord = {
    hasEnded: async () => ended,
    end: async () => {},
  };
  const auth = createAuth({
    name: "shell",
    role: { kind: "shell" },
    url: appUrl,
    auth0: { domain: "auth.example", shellClientId: "shell-client" },
    client: {
      clientId: "shell-client",
      clientSecret: "shell-secret",
      cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
    },
    signOutRecord: { name: "sign-out-record" },
    record,
    customFetch: auth0.customFetch,
  });
  return { auth, auth0 };
}

/** The Session cookie after `alice` signs in. */
async function signIn({ auth, auth0 }: Awaited<ReturnType<typeof setUp>>) {
  const login = await auth.route.loader({
    request: new Request(`${appUrl}/auth/login?returnTo=%2F`),
  });
  const callback = await auth.route.loader({
    request: new Request(
      auth0.authorize(login.headers.get("Location")!, alice, "sid-1"),
      { headers: { Cookie: cookiesFrom(login) } },
    ),
  });
  return cookiesFrom(callback);
}

function cookiesFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
}

/** `fetch("/nudges/token")` from the page, through the middleware. */
async function fetchToken(
  { auth }: Awaited<ReturnType<typeof setUp>>,
  cookie: string | undefined,
  linked: NudgeLinks | undefined,
) {
  const request = new Request(`${appUrl}/nudges/token`, {
    headers: { "Sec-Fetch-Dest": "empty", ...(cookie && { Cookie: cookie }) },
  });
  const context = new RouterContextProvider();
  const loader = nudgeTokenLoader("account", () => linked);
  return (await auth.middleware(
    {
      request,
      context,
      url: new URL(request.url),
      pattern: "/nudges/token",
      params: {},
    },
    async () => loader({ context }),
  )) as Response;
}

describe("the token route", () => {
  it("gives a live Session a token for its App's topic, and where to connect", async () => {
    const setup = await setUp();

    const response = await fetchToken(setup, await signIn(setup), links);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      token: expect.any(String),
      url: "wss://iot.example/mqtt?x-amz-customauthorizer-name=poc-test-Authorizer",
      topic: "poc/test/account",
    });
    expect(verifyToken(body.token, { secret: "a-stage-secret" })).toBe(
      "account",
    );
  });

  it("refuses a signed-out User", async () => {
    const response = await fetchToken(await setUp(), undefined, links);

    expect(response.ok).toBe(false);
    expect(await response.text()).not.toContain("token");
  });

  it("refuses a Session whose sign-out is recorded", async () => {
    const setup = await setUp({ ended: true });

    const response = await fetchToken(setup, await signIn(setup), links);

    expect(response.ok).toBe(false);
    expect(await response.text()).not.toContain("token");
  });

  it("has nothing to give without the Realtime links", async () => {
    const setup = await setUp();

    const response = await fetchToken(setup, await signIn(setup), undefined);

    expect(response.status).toBe(404);
  });
});
