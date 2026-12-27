import {
  type CheckedCredential,
  getImpersonation,
  getSid,
  getUser,
  userContext,
} from "@poc/auth/react-router.server";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import {
  createStaticHandler,
  type MiddlewareFunction,
  RouterContextProvider,
} from "react-router";
import { expect, it, vi } from "vitest";

import { credentialHeader } from "./index.ts";
import { homeEndpoint, toolEndpoints } from "./react-router.server.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ada = { id: "auth0|ada", name: "Ada", email: "ada@example.com" };

const refused = (reason: "assertion" | "unavailable" | "not-configured") =>
  ({ kind: "refused", reason }) satisfies CheckedCredential;
/** A check that knows only the credentials in `known`. */
const checking =
  (known: Record<string, CheckedCredential>) => async (credential: string) =>
    known[credential] ?? refused("assertion");

interface Options {
  credential?: string;
  permitted?: Parameters<typeof homeEndpoint>[0]["permitted"];
  read?: Parameters<typeof homeEndpoint>[0]["read"];
  maintenance?: Response;
}

/**
 * A `method` request to a stand-in App whose root wraps its middleware by
 * both endpoints', as Time's and Entities' do, where every page is Ada's.
 */
async function ask(
  path: string,
  { credential, permitted, read, maintenance }: Options = {},
) {
  const log = vi.fn();
  const home = homeEndpoint({
    slug: "library",
    checkHomeCredential: checking({
      "home's": { kind: "user", sid: "sid-1", user: alice },
      "home's, as alice": {
        kind: "user",
        sid: "sid-2",
        user: alice,
        impersonator: ada,
      },
      "no record": refused("unavailable"),
      "no key": refused("not-configured"),
    }),
    permitted,
    read:
      read ??
      (({ context, request }) => ({
        reader: getUser(context).email,
        sid: getSid(context),
        impersonator: getImpersonation(context).impersonator?.email,
        search: new URL(request.url).search,
      })),
    log,
  });
  const tools = toolEndpoints<undefined>({
    slug: "library",
    tools: [],
    checkCredential: checking({
      "the shell's": { kind: "user", sid: "sid-1", user: alice },
    }),
    context: () => undefined,
    log,
  });
  const page: MiddlewareFunction<Response> = ({ context }, next) => {
    context.set(userContext, ada);
    return next();
  };
  const handler = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: [
        home.maintenance(tools.maintenance((_, next) => maintenance ?? next())),
        home.signIn(tools.signIn(page)),
        ({ context }, next) => {
          context.set(
            fgaContext,
            fakeAsker({ "app:library": ["can_use_tools"] }),
          );
          return next();
        },
        home.gate(
          tools.gate(() => new Response('"not permitted"', { status: 403 })),
        ),
      ] as MiddlewareFunction[],
      children: [
        { id: "home", path: "home", loader: home.loader },
        // As a page's own route would be reached: past the pages' sign-in.
        { id: "home-data", path: "home.data", loader: home.loader },
        { id: "tools", path: "tools", loader: tools.list.loader },
      ],
    },
  ]);
  const request = new Request(`https://library.test${path}`, {
    headers: credential ? { [credentialHeader]: credential } : {},
  });
  const response = (await handler.queryRoute(request, {
    requestContext: new RouterContextProvider(),
    generateMiddlewareResponse: async (queryRoute) =>
      (await queryRoute(request)) as Response,
  })) as Response;
  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json()) as unknown,
    log,
  };
}

it.each(["/home", "/home/", "/HOME", "/%68ome"])(
  "answers %s as Home's credential's User, uncached",
  async (path) => {
    const { status, headers, body } = await ask(`${path}?account=1`, {
      credential: "home's, as alice",
    });

    expect({ status, body }).toEqual({
      status: 200,
      body: {
        reader: "alice@example.com",
        sid: "sid-2",
        impersonator: "ada@example.com",
        search: "?account=1",
      },
    });
    expect(headers.get("Cache-Control")).toBe("no-store");
  },
);

it.each([
  ["none", undefined, 0],
  ["one that isn't valid", "forged", 1],
  ["the Shell's", "the shell's", 1],
])("answers 401 to a credential that's %s", async (_, credential, logged) => {
  const { status, body, log } = await ask("/home", { credential });

  expect({ status, body }).toEqual({
    status: 401,
    body: { error: "credential" },
  });
  expect(log.mock.calls).toEqual(
    Array(logged).fill(["library's /home refused a credential: assertion."]),
  );
});

it.each(["no record", "no key"])(
  "answers 503 where it can't check one, for want of %s",
  async (credential) => {
    expect(await ask("/home", { credential })).toMatchObject({
      status: 503,
      body: { error: "unavailable" },
    });
  },
);

it("answers Maintenance as a marked 503, with when to try again", async () => {
  const { status, headers, body } = await ask("/home", {
    credential: "home's",
    maintenance: new Response("<h1>Shut</h1>", {
      status: 503,
      headers: { "Retry-After": "120" },
    }),
  });

  expect({ status, body }).toEqual({
    status: 503,
    body: { error: "maintenance", maintenance: true },
  });
  expect(headers.get("Retry-After")).toBe("120");
});

it("answers 403, having read nothing, to a User who isn't permitted", async () => {
  const read = vi.fn();

  expect(
    await ask("/home", {
      credential: "home's",
      permitted: async () => false,
      read,
    }),
  ).toMatchObject({ status: 403, body: { error: "not_permitted" } });
  expect(read).not.toHaveBeenCalled();
});

it.each<[string, Options]>([
  [
    "asked who's permitted",
    { permitted: () => Promise.reject(new FgaUnavailable()) },
  ],
  ["reading", { read: () => Promise.reject(new FgaUnavailable()) }],
])("answers 503 when FGA doesn't answer, %s", async (_, options) => {
  expect(
    await ask("/home", { credential: "home's", ...options }),
  ).toMatchObject({ status: 503, body: { error: "unavailable" } });
});

it("refuses a request that reached its route by a Session, Home's credential or not", async () => {
  // Past the App gate, which isn't this one's to ask.
  const home = homeEndpoint({
    slug: "library",
    checkHomeCredential: async () => ({ kind: "user", user: alice }),
    read: () => "read",
  });
  const context = new RouterContextProvider();
  context.set(userContext, ada);
  const request = new Request("https://library.test/home.data", {
    headers: { [credentialHeader]: "home's" },
  });

  expect((await home.loader({ request, context })).status).toBe(401);
  expect(await ask("/home.data", { credential: "home's" })).toMatchObject({
    status: 403,
    body: "not permitted",
  });
});

it("leaves the Tools refusing Home's credential, where the Shell's is taken", async () => {
  expect(await ask("/tools", { credential: "the shell's" })).toMatchObject({
    status: 200,
    body: { tools: [] },
  });
  expect(await ask("/tools", { credential: "home's" })).toMatchObject({
    status: 401,
    body: { error: "credential" },
  });
});

it("gives the Tools' route nothing for a request checked for /home", async () => {
  const check = async (): Promise<CheckedCredential> => ({
    kind: "user",
    sid: "sid-1",
    user: alice,
  });
  const home = homeEndpoint({
    slug: "library",
    checkHomeCredential: check,
    read: () => "read",
  });
  const tools = toolEndpoints<undefined>({
    slug: "library",
    tools: [],
    checkCredential: check,
    context: () => undefined,
  });
  const context = new RouterContextProvider();
  const request = new Request("https://library.test/home", {
    headers: { [credentialHeader]: "home's" },
  });
  await home.signIn(() => {
    throw new Error("the pages' sign-in is never asked");
  })(
    {
      request,
      url: new URL(request.url),
      context,
      params: {},
      pattern: "/home",
    },
    async () => new Response(),
  );

  expect((await home.loader({ request, context })).status).toBe(200);
  expect(tools.list.loader({ context }).status).toBe(401);
});
