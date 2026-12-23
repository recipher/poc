import {
  type CheckedCredential,
  getImpersonation,
  getSid,
  getUser,
  userContext,
} from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import {
  createStaticHandler,
  type MiddlewareFunction,
  RouterContextProvider,
} from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { FgaUnavailable } from "@poc/fga";

import { credentialHeader, defineTool, DoFailed, notFound } from "./index.ts";
import { toolEndpoints } from "./react-router.server.ts";
import { appServer } from "./react-router.testing.ts";

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ada = { id: "auth0|ada", name: "Ada", email: "ada@example.com" };

/** What the stand-in App hands its Tools. */
interface Library {
  reader: string;
  sid: string | undefined;
  impersonator: string | undefined;
  fga: ReturnType<typeof fakeAsker>;
}

const whoAmI = defineTool({
  name: "who_am_i",
  description: "Who the Tool runs as.",
  kind: "reads",
  input: z.object({ shout: z.boolean().default(false) }),
  output: z.object({
    reader: z.string(),
    sid: z.string().optional(),
    impersonator: z.string().optional(),
  }),
  async run({ shout }, { reader, sid, impersonator }: Library) {
    return {
      reader: shout ? reader.toUpperCase() : reader,
      sid,
      impersonator,
      secret: "never declared",
    };
  },
});

const getBook = defineTool({
  name: "get_book",
  description: "One book, by id.",
  kind: "reads",
  input: z.object({ id: z.string() }),
  output: z.object({ title: z.string() }),
  async run({ id }, { fga }: Library) {
    // Asks FGA about the record, as an App's data layer does.
    await fga.check(`book:${id}`, "can_view");
    return notFound("book");
  },
});

/** The keys `borrow_book` has lent a book for. */
const borrowed: string[] = [];

const borrowBook = defineTool({
  name: "borrow_book",
  description: "Borrows a book for the User.",
  kind: "acts",
  action: "Borrow a book",
  input: z.object({ id: z.string() }),
  output: z.object({ borrowed: z.boolean() }),
  async propose({ id }, { reader, fga }: Library) {
    if (id === "unsure") {
      // FGA goes silent once the gate has asked it, as the Tool asks.
      fga.unavailable = true;
      await fga.check(`book:${id}`, "can_view");
    }
    return { summary: `Book ${id}, for ${reader}`, fingerprint: `${id}` };
  },
  async done(key) {
    return borrowed.includes(key) ? { borrowed: true } : undefined;
  },
  async do({ id }, _context, key) {
    // As if FGA went silent after the loan was written.
    if (id === "written") throw new FgaUnavailable();
    borrowed.push(key);
    return { borrowed: true };
  },
});

/** The credentials the stand-in App's check knows, and what each is. */
const credentials: Record<string, CheckedCredential> = {
  "alice's": { kind: "user", sid: "sid-1", user: alice },
  "ada's, as alice": {
    kind: "user",
    sid: "sid-2",
    user: alice,
    impersonator: ada,
  },
  // The gateway's (ADR 0101): no Session, so no `sid`.
  "alice's, from the gateway": { kind: "user", user: alice },
  "signed out": { kind: "refused", reason: "signed-out" },
  forged: { kind: "refused", reason: "assertion" },
  "no record": { kind: "refused", reason: "unavailable" },
  "no key": { kind: "refused", reason: "not-configured" },
};

const mayUse: Grants = { "app:library": ["can_use_tools"] };

/**
 * A request to a stand-in App wired as an App's root wires the endpoints:
 * each of the pages' middleware wrapped, so a tool endpoint gets the
 * credential check in place of sign-in and the tool gate in place of the
 * App gate.
 */
async function ask(
  path: string,
  {
    method = "GET",
    headers = {},
    body,
    grants = mayUse,
    fgaDown = false,
    maintenance,
  }: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
    grants?: Grants;
    fgaDown?: boolean;
    maintenance?: Response;
  } = {},
) {
  const log = vi.fn();
  const logCall = vi.fn();
  const pages = { signIn: vi.fn(), gate: vi.fn() };
  const endpoints = toolEndpoints<Library>({
    slug: "library",
    tools: [whoAmI, getBook, borrowBook],
    checkCredential: async (credential) =>
      credentials[credential] ?? { kind: "refused", reason: "assertion" },
    context: (context) => ({
      reader: getUser(context).email,
      sid: getSid(context),
      impersonator: getImpersonation(context).impersonator?.email,
      fga: context.get(fgaContext) as ReturnType<typeof fakeAsker>,
    }),
    log,
    logCall,
  });
  const pagesMaintenance: MiddlewareFunction<Response> = (_, next) =>
    maintenance ?? next();
  const pagesSignIn: MiddlewareFunction<Response> = ({ context }, next) => {
    pages.signIn();
    // As a Session cookie would: the pages' User is always Ada.
    context.set(userContext, ada);
    return next();
  };
  const pagesGate: MiddlewareFunction<Response> = (_, next) => {
    pages.gate();
    return next();
  };
  const handler = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: [
        endpoints.maintenance(pagesMaintenance),
        endpoints.signIn(pagesSignIn),
        // The App's own, asking FGA as the request's User.
        ({ context }, next) => {
          context.set(fgaContext, fakeAsker(grants, { unavailable: fgaDown }));
          return next();
        },
        endpoints.gate(pagesGate),
      ] as MiddlewareFunction[],
      children: [
        { id: "tools", path: "tools", loader: endpoints.list.loader },
        { id: "tool", path: "tools/:name", action: endpoints.run.action },
        { id: "page", path: "page", loader: () => Response.json("a page") },
      ],
    },
  ]);
  const request = new Request(`https://library.test${path}`, {
    method,
    headers: {
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...headers,
    },
    ...(body !== undefined && {
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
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
    pages,
    log,
    logCall,
  };
}

const asAlice = { [credentialHeader]: "alice's" };

/** Runs the Tool `name` with `input`, as `headers` say. */
function run(
  name: string,
  input: unknown,
  options: Parameters<typeof ask>[1] = {},
) {
  return ask(`/tools/${name}`, {
    method: "POST",
    headers: asAlice,
    body: { input },
    ...options,
  });
}

/**
 * Runs the acting Tool `borrow_book` on book 7, with `step` as the call's
 * and whatever else of a call `at` holds.
 */
const borrow = (step?: unknown, at: Record<string, unknown> = {}) =>
  ask("/tools/borrow_book", {
    method: "POST",
    headers: asAlice,
    body: { input: { id: "7" }, ...(step !== undefined && { step }), ...at },
  });

describe("the listing endpoint", () => {
  it("lists the App's Tools to a request with the credential", async () => {
    const { status, body, headers } = await ask("/tools", { headers: asAlice });
    expect(status).toBe(200);
    expect(body).toEqual({
      tools: [
        expect.objectContaining({ name: "who_am_i", kind: "reads" }),
        expect.objectContaining({ name: "get_book", carriesHolidays: false }),
        expect.objectContaining({ name: "borrow_book", kind: "acts" }),
      ],
    });
    expect(headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("the running endpoint", () => {
  it("answers 200 with the Tool's result, stripped to its declared output, run as the credential's User in their Session", async () => {
    expect(await run("who_am_i", { shout: true })).toMatchObject({
      status: 200,
      body: { result: { reader: "ALICE@EXAMPLE.COM", sid: "sid-1" } },
    });
  });

  it("runs as the Impersonated User during an Impersonation, with the Impersonator beside them", async () => {
    const { body } = await run(
      "who_am_i",
      {},
      { headers: { [credentialHeader]: "ada's, as alice" } },
    );
    expect(body).toEqual({
      result: {
        reader: "alice@example.com",
        sid: "sid-2",
        impersonator: "ada@example.com",
      },
    });
  });

  it("runs as the User of a credential from no Session, with no sid", async () => {
    const { status, body } = await run(
      "who_am_i",
      {},
      { headers: { [credentialHeader]: "alice's, from the gateway" } },
    );
    expect(status).toBe(200);
    expect(body).toEqual({ result: { reader: "alice@example.com" } });
  });

  it("answers 200 with a refusal for fields that don't fit", async () => {
    expect(await run("who_am_i", { shout: "loudly" })).toMatchObject({
      status: 200,
      body: { refusal: { reason: "invalid_input" } },
    });
  });

  it("answers 200 with a refusal for a body that isn't JSON", async () => {
    expect(
      await ask("/tools/get_book", {
        method: "POST",
        headers: asAlice,
        body: "{not json",
      }),
    ).toMatchObject({
      status: 200,
      body: { refusal: { reason: "invalid_input" } },
    });
  });

  it("answers 200 with the one refusal for a record not found", async () => {
    expect(await run("get_book", { id: "9" })).toEqual(
      expect.objectContaining({
        status: 200,
        body: {
          refusal: {
            reason: "not_found",
            message: "No such book among those the User can see.",
          },
        },
      }),
    );
  });

  it("logs each call's Tool, App, User, Conversation and reply, time, outcome and row count, and never its input or result", async () => {
    const { logCall } = await ask("/tools/who_am_i", {
      method: "POST",
      headers: asAlice,
      body: {
        input: { shout: true },
        asked: { conversation: "01CONVERSATION", reply: "01REPLY" },
      },
    });
    expect(logCall.mock.calls).toEqual([
      [
        {
          tool: "who_am_i",
          app: "library",
          sub: "auth0|alice",
          conversation: "01CONVERSATION",
          reply: "01REPLY",
          ms: expect.any(Number),
          outcome: "result",
          rows: 1,
        },
      ],
    ]);

    const refused = await run("get_book", { id: "b1" });
    expect(refused.logCall.mock.calls).toEqual([
      [expect.objectContaining({ tool: "get_book", outcome: "not_found" })],
    ]);
    const missing = await run("burn_book", {});
    expect(missing.logCall.mock.calls).toEqual([
      [expect.objectContaining({ tool: "burn_book", outcome: "no_such_tool" })],
    ]);
  });

  it("logs no Conversation or reply id that isn't fit to log", async () => {
    const { logCall, status } = await ask("/tools/who_am_i", {
      method: "POST",
      headers: asAlice,
      body: { input: {}, asked: { conversation: "a\nforged line", reply: 7 } },
    });
    expect(status).toBe(200);
    const [[entry]] = logCall.mock.calls as [[Record<string, unknown>]];
    expect(entry).not.toHaveProperty("conversation");
    expect(entry).not.toHaveProperty("reply");
  });

  it("answers 404 for no such Tool", async () => {
    expect(await run("burn_book", {})).toMatchObject({
      status: 404,
      body: { error: "no_such_tool" },
    });
  });

  it("answers 503, unmarked, when FGA stops answering while the Tool runs", async () => {
    const fga = fakeAsker(mayUse);
    const logCall = vi.fn();
    const check = fga.check.bind(fga);
    // Answers the gate, then goes quiet.
    fga.check = async (...args) => {
      const answer = await check(...args);
      fga.unavailable = true;
      return answer;
    };
    const endpoints = toolEndpoints<Library>({
      slug: "library",
      tools: [getBook],
      checkCredential: async () => credentials["alice's"],
      context: () => ({
        reader: "",
        sid: undefined,
        impersonator: undefined,
        fga,
      }),
      logCall,
    });
    await fga.check("app:library", "can_use_tools");
    const context = new RouterContextProvider();
    const request = new Request("https://library.test/tools/get_book", {
      method: "POST",
      headers: asAlice,
      body: JSON.stringify({ input: { id: "1" } }),
    });
    const response = (await endpoints.signIn(() => {
      throw new Error("the pages' sign-in is never asked");
    })(
      {
        request,
        url: new URL(request.url),
        context,
        params: {},
        pattern: "/tools/:name",
      },
      () =>
        endpoints.run.action({
          request,
          params: { name: "get_book" },
          context,
        }),
    )) as Response;
    expect(logCall).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "unavailable" }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
  });
});

describe.each([
  ["the listing endpoint", "/tools", "GET"],
  ["the running endpoint", "/tools/who_am_i", "POST"],
])("%s", (_, path, method) => {
  const call = (options: Parameters<typeof ask>[1] = {}) =>
    ask(path, {
      method,
      ...(method === "POST" && { body: { input: {} } }),
      ...options,
    });

  it("answers 401 without the credential, and never asks the pages' sign-in, so a Session cookie doesn't work there", async () => {
    const { status, body, pages } = await call({
      headers: { Cookie: "poc_library=a-live-session" },
    });
    expect(status).toBe(401);
    expect(body).toEqual({ error: "credential" });
    expect(pages.signIn).not.toHaveBeenCalled();
    expect(pages.gate).not.toHaveBeenCalled();
  });

  it.each(["signed out", "forged", "anything else"])(
    "answers 401 for a credential that is %s, logging why and never the credential",
    async (credential) => {
      const { status, body, log } = await call({
        headers: { [credentialHeader]: credential },
      });
      expect(status).toBe(401);
      expect(body).toEqual({ error: "credential" });
      expect(log).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.mock.calls)).not.toContain(credential);
    },
  );

  it.each(["no record", "no key"])(
    "answers 503, unmarked, when the App can't check a credential (%s)",
    async (credential) => {
      const { status, body } = await call({
        headers: { [credentialHeader]: credential },
      });
      expect(status).toBe(503);
      expect(body).toEqual({ error: "unavailable" });
    },
  );

  it("answers 403 to a User who may not use the App's Tools, though they may view it", async () => {
    const { status, body } = await call({
      headers: asAlice,
      grants: { "app:library": ["can_view"] },
    });
    expect(status).toBe(403);
    expect(body).toEqual({ error: "not_permitted" });
  });

  it("answers 503, unmarked, when FGA doesn't answer the gate, never a no", async () => {
    const { status, body } = await call({ headers: asAlice, fgaDown: true });
    expect(status).toBe(503);
    expect(body).toEqual({ error: "unavailable" });
  });

  it("answers 503 marked as Maintenance under Maintenance, before the credential is looked at, keeping Retry-After", async () => {
    const { status, body, headers } = await call({
      maintenance: new Response("<html>Down for maintenance</html>", {
        status: 503,
        headers: { "Retry-After": "120", "Content-Type": "text/html" },
      }),
    });
    expect(status).toBe(503);
    expect(body).toEqual({ error: "maintenance", maintenance: true });
    expect(headers.get("Retry-After")).toBe("120");
    expect(headers.get("Content-Type")).toMatch(/json/);
  });
});

describe("the running endpoint, for a Tool that acts", () => {
  beforeEach(() => {
    borrowed.length = 0;
  });

  it("refuses a call with no step, or with one it doesn't know, and does nothing", async () => {
    for (const step of [undefined, "run", true]) {
      expect(await borrow(step)).toMatchObject({
        status: 200,
        body: { refusal: { reason: "invalid_call" } },
      });
    }
    expect(borrowed).toEqual([]);
  });

  it("answers the propose step with what it would do, as the credential's User, and does nothing", async () => {
    const { status, body, logCall } = await borrow("propose");
    expect(status).toBe(200);
    expect(body).toEqual({
      proposal: {
        action: "Borrow a book",
        summary: "Book 7, for alice@example.com",
        fingerprint: "7",
      },
    });
    expect(borrowed).toEqual([]);
    expect(logCall).toHaveBeenCalledWith(
      expect.objectContaining({ tool: "borrow_book", outcome: "proposal" }),
    );
  });

  it("does it at the do step, once for the call's key", async () => {
    const at = { key: "01KEY", fingerprint: "7" };
    const { body, logCall } = await borrow("do", at);
    expect(body).toEqual({ result: { borrowed: true } });
    expect(logCall).toHaveBeenCalledWith(
      expect.objectContaining({ tool: "borrow_book", outcome: "result" }),
    );

    expect(await borrow("do", at)).toMatchObject({
      status: 200,
      body: { result: { borrowed: true } },
    });
    expect(borrowed).toEqual(["01KEY"]);
  });

  it("does nothing at the do step without a key and a fingerprint that are strings", async () => {
    for (const at of [{}, { key: 7, fingerprint: "7" }, { key: "01KEY" }]) {
      expect(await borrow("do", at)).toMatchObject({
        status: 200,
        body: { refusal: { reason: "invalid_call" } },
      });
    }
    expect(borrowed).toEqual([]);
  });

  it("does nothing where the fingerprint isn't what it would do now, and answers that", async () => {
    const { status, body, logCall } = await borrow("do", {
      key: "01KEY",
      fingerprint: "6",
    });
    expect(status).toBe(200);
    expect(body).toEqual({
      proposal: {
        action: "Borrow a book",
        summary: "Book 7, for alice@example.com",
        fingerprint: "7",
      },
    });
    expect(borrowed).toEqual([]);
    expect(logCall).toHaveBeenCalledWith(
      expect.objectContaining({ tool: "borrow_book", outcome: "out_of_date" }),
    );
  });

  const borrowing = (id: string) =>
    ask("/tools/borrow_book", {
      method: "POST",
      headers: asAlice,
      body: { input: { id }, step: "do", key: "01KEY", fingerprint: id },
    });

  it("answers 503, its word that it did nothing, where FGA doesn't answer before do begins", async () => {
    const { status, body } = await borrowing("unsure");
    expect(status).toBe(503);
    expect(body).toEqual({ error: "unavailable" });
    expect(borrowed).toEqual([]);
  });

  it("never answers that 503 for what do throws, FGA's silence included: it may have been done", async () => {
    await expect(borrowing("written")).rejects.toBeInstanceOf(DoFailed);
  });

  it("asks the tool gate afresh at the do step", async () => {
    expect(
      await ask("/tools/borrow_book", {
        method: "POST",
        headers: asAlice,
        body: {
          input: { id: "7" },
          step: "do",
          key: "01KEY",
          fingerprint: "7",
        },
        grants: {},
      }),
    ).toMatchObject({ status: 403 });
    expect(borrowed).toEqual([]);
  });
});

describe.each([
  ["the listing endpoint in another case", "/Tools", "GET"],
  ["the listing endpoint, percent-encoded", "/%74ools", "GET"],
  ["the listing endpoint with a trailing slash", "/TOOLS/", "GET"],
  ["the running endpoint in another case", "/TOOLS/who_am_i", "POST"],
  ["the running endpoint, percent-encoded", "/%74ools/who_am_i", "POST"],
  [
    "the running endpoint, encoded and in another case",
    "/%54OOLS/who_am_i",
    "POST",
  ],
])(
  "%s, which the router matches as it does the plain path",
  (_, path, method) => {
    const call = (options: Parameters<typeof ask>[1] = {}) =>
      ask(path, {
        method,
        ...(method === "POST" && { body: { input: {} } }),
        ...options,
      });

    it("answers 401 to a Session cookie without the credential, and never asks the pages' sign-in", async () => {
      const { status, body, pages, logCall } = await call({
        headers: { Cookie: "poc_library=a-live-session" },
      });
      expect(status).toBe(401);
      expect(body).toEqual({ error: "credential" });
      expect(pages.signIn).not.toHaveBeenCalled();
      expect(pages.gate).not.toHaveBeenCalled();
      expect(logCall).not.toHaveBeenCalled();
    });

    it("answers the credential as the plain path does", async () => {
      expect((await call({ headers: asAlice })).status).toBe(200);
      expect(
        (
          await call({
            headers: asAlice,
            grants: { "app:library": ["can_view"] },
          })
        ).status,
      ).toBe(403);
    });
  },
);

describe("a tool endpoint's route, reached without the credential check", () => {
  // As if a path the wrappers took for a page's had matched the route: the
  // pages' sign-in has put a Session's User in context.
  const endpoints = toolEndpoints<Library>({
    slug: "library",
    tools: [whoAmI],
    checkCredential: async () => credentials["alice's"],
    context: () => {
      throw new Error("no Tool runs");
    },
    logCall: () => {
      throw new Error("no call is logged");
    },
  });
  const signedInByASession = () => {
    const context = new RouterContextProvider();
    context.set(userContext, ada);
    return context;
  };

  it("refuses to list the Tools, with 401", async () => {
    const response = endpoints.list.loader({ context: signedInByASession() });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "credential" });
  });

  it("refuses to run a Tool, with 401, the credential's header or not", async () => {
    const response = await endpoints.run.action({
      request: new Request("https://library.test/tools/who_am_i", {
        method: "POST",
        headers: asAlice,
        body: JSON.stringify({ input: {} }),
      }),
      params: { name: "who_am_i" },
      context: signedInByASession(),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "credential" });
  });
});

describe("the App's pages", () => {
  it("keep their own sign-in and gate, and take no credential", async () => {
    const { status, body, pages } = await ask("/page", { headers: asAlice });
    expect(status).toBe(200);
    expect(body).toBe("a page");
    expect(pages.signIn).toHaveBeenCalledOnce();
    expect(pages.gate).toHaveBeenCalledOnce();
  });

  it("keep their Maintenance page", async () => {
    const handler = toolEndpoints<Library>({
      slug: "library",
      tools: [],
      checkCredential: async () => credentials.forged,
      context: () => {
        throw new Error("no Tool runs");
      },
    }).maintenance(async () => new Response("the page", { status: 503 }));
    const response = (await handler(
      {
        request: new Request("https://library.test/page"),
        url: new URL("https://library.test/page"),
        context: new RouterContextProvider(),
        params: {},
        pattern: "/page",
      },
      async () => new Response("next"),
    )) as Response;
    expect(await response.text()).toBe("the page");
  });
});

describe("a path under /tools that is neither endpoint's", () => {
  const secret = "what only the pages' Users may see";

  /**
   * A request to the stand-in App served as the built server serves it,
   * where a path no tool endpoint's route matches is a page's, with the
   * root's loader run for it. Its pages take a Session, which no request
   * here has, and its Tools every User.
   */
  async function serve(path: string, init: RequestInit = {}) {
    const rootLoader = vi.fn(() => ({ secret }));
    const pages = { signIn: vi.fn() };
    const endpoints = toolEndpoints<Library>({
      slug: "library",
      tools: [whoAmI],
      checkCredential: async (credential) =>
        credentials[credential] ?? { kind: "refused", reason: "assertion" },
      context: (context) => ({
        reader: getUser(context).email,
        sid: undefined,
        impersonator: undefined,
        fga: fakeAsker(mayUse),
      }),
      logCall: () => {},
    });
    const server = appServer({
      middleware: [
        endpoints.maintenance((_, next) => next()),
        endpoints.signIn(() => {
          pages.signIn();
          return new Response(null, {
            status: 302,
            headers: { Location: "/auth/login" },
          });
        }),
        (({ context }, next) => {
          context.set(fgaContext, fakeAsker(mayUse));
          return next();
        }) satisfies MiddlewareFunction<Response>,
        endpoints.gate(() => {
          throw new Error("the pages' gate is behind their sign-in");
        }),
      ],
      loader: rootLoader,
      list: endpoints.list.loader,
      run: endpoints.run.action,
    });
    const response = await server(
      new Request(`https://library.test${path}`, {
        ...init,
        headers: { ...asAlice, ...init.headers },
      }),
    );
    return {
      status: response.status,
      text: await response.text(),
      rootLoader,
      pages,
    };
  }

  it.each([
    ["a deeper path", "/tools/a/b", {}],
    ["a deeper path in another case", "/TOOLS/who_am_i/extra", {}],
    ["a deeper path with a trailing slash", "/tools/who_am_i/extra/", {}],
    ["the running endpoint's data request", "/tools/who_am_i.data", {}],
    ["the listing endpoint's data request", "/tools.data", {}],
    ["the listing endpoint's data request, as an index", "/tools/_.data", {}],
    ["a deeper path's data request", "/tools/a/b.data", {}],
    [
      "the running endpoint's data request, posted",
      "/tools/who_am_i.data",
      {
        method: "POST",
        headers: { Origin: "https://library.test" },
        body: JSON.stringify({ input: {} }),
      },
    ],
  ] satisfies [string, string, RequestInit][])(
    "takes %s for a page's, so the credential opens nothing there",
    async (_, path, init) => {
      const { status, text, rootLoader, pages } = await serve(path, init);
      expect(rootLoader).not.toHaveBeenCalled();
      expect(text).not.toContain(secret);
      expect(pages.signIn).toHaveBeenCalledOnce();
      // The pages' sign-in, sending a request with no Session to sign in.
      expect([302, 202]).toContain(status);
    },
  );

  it.each([
    ["/tools", "GET"],
    ["/tools/", "GET"],
    ["/tools/who_am_i", "POST"],
    ["/tools/who_am_i/", "POST"],
  ])("still answers the credential at %s", async (path, method) => {
    const { status, rootLoader, pages } = await serve(path, {
      method,
      ...(method === "POST" && { body: JSON.stringify({ input: {} }) }),
    });
    expect(status).toBe(200);
    expect(rootLoader).not.toHaveBeenCalled();
    expect(pages.signIn).not.toHaveBeenCalled();
  });
});
