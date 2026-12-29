/**
 * `@poc/auth/react-router.testing`: a signed-in User for each App's test of
 * its real root middleware, with Auth0 and the sign-out record in memory.
 * Vendored, so an External App's test has it too.
 */
import { type MiddlewareFunction, RouterContextProvider } from "react-router";

import { fakeAuth0 } from "./core/fake-auth0";
import type * as adapter from "./react-router.server";
import { standInClient, standInLinks } from "./testing";

type Adapter = typeof adapter;
type Auth = ReturnType<Adapter["appAuth"]>;

/** Alice, whom the stand-in signs in. */
const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };

/**
 * Each `Origin` an App must refuse on a request with a Session that isn't a
 * read, by whose it is: undefined for none. The App's own URL is
 * `https://<slug>.test`, and the Shell's `https://shell.test`.
 */
export const badOrigins: [string, string | undefined][] = [
  ["another site's", "https://evil.example"],
  ["a sibling's", "https://sibling.test"],
  ["the Shell's", "https://shell.test"],
  ["a null", "null"],
  ["no", undefined],
];

/**
 * Sign-in for the App `slug`. For the App's `Resource`, `links` are the
 * platform's and `client` its own `<App>Auth`. Its
 * `@poc/auth/react-router.server` must be `adapter` of the real one, whose
 * `appAuth` then signs in at the stand-in Auth0.
 */
export async function signInStandIn(slug: string) {
  const auth0 = await fakeAuth0(standInLinks.Auth0.domain);
  const ended = new Set<string>();
  return {
    links: standInLinks,
    client: standInClient(slug),
    adapter: (real: Adapter): Adapter => ({
      ...real,
      appAuth: (name, links, env) =>
        real.appAuth(
          name,
          {
            ...links,
            customFetch: auth0.customFetch,
            record: {
              hasEnded: async (sid) => ended.has(sid),
              end: async (sid) => void ended.add(sid),
            },
          },
          env,
        ),
    }),
    /** Signs Alice in to the App at `url`, giving her Session's cookie. */
    async signIn(auth: Auth, url: string) {
      const login = await auth.handler(
        new Request(`${url}/auth/login?returnTo=%2F`),
      );
      const callback = await auth.handler(
        new Request(auth0.authorize(login.headers.get("Location")!, alice), {
          headers: { Cookie: cookiesFrom(login) },
        }),
      );
      return cookiesFrom(callback);
    },
  };
}

function cookiesFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
}

/** What a route's action is given, past the root's middleware. */
export type PastMiddleware = {
  request: Request;
  url: URL;
  context: RouterContextProvider;
};

/**
 * Runs `request` through an App's root `middleware` as React Router does,
 * then `route`: a route's action, or a stand-in that says it ran.
 */
export async function throughMiddleware(
  middleware: readonly unknown[],
  request: Request,
  route: (args: PastMiddleware) => Response | Promise<Response>,
): Promise<Response> {
  const url = new URL(request.url);
  const context = new RouterContextProvider();
  const run = async (i: number): Promise<Response> => {
    if (i === middleware.length) return route({ request, url, context });
    const step = middleware[i] as MiddlewareFunction<Response>;
    const answer = await step(
      { request, url, context, params: {}, pattern: "/*" },
      () => run(i + 1),
    );
    return answer ?? run(i + 1);
  };
  return run(0);
}
