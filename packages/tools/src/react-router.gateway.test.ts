import { generateKeyPairSync } from "node:crypto";

import type { CheckedCredential } from "@poc/auth/core/auth";
import { signCredential } from "@poc/auth/core/credential";
import { fakeAuth0 } from "@poc/auth/core/fake-auth0";
import { signGatewayCredential } from "@poc/auth/core/gateway-credential";
import { createAuth } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  type AnyTool,
  credentialHeader,
  defineTool,
  type ToolCall,
} from "./index.ts";
import { toolEndpoints } from "./react-router.server.ts";
import { appServer } from "./react-router.testing.ts";

// What the MCP gateway's credential may run (ADR 0101), at the endpoints of
// a stand-in App on `qa` whose real check takes both kinds, each really
// signed.

const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };
const audience = "https://tools.example";
const clientId = "gateway-client";

/** Every function of a Tool that ran, its input's check included. */
const ran: string[] = [];

/** What a Tool takes: an id, noting that it was looked at. */
const input = z.object({ id: z.string() }).transform((value) => {
  ran.push("input");
  return value;
});
const output = z.object({ id: z.string() });

const getBook = defineTool({
  name: "get_book",
  description: "One book.",
  kind: "reads",
  input,
  output,
  async run({ id }) {
    ran.push("run");
    return { id };
  },
});

const acting = {
  description: "Borrows a book.",
  action: "Borrow a book",
  input,
  output,
  async propose({ id }: { id: string }) {
    ran.push("propose");
    return { summary: `Book ${id}`, fingerprint: id };
  },
  async done() {
    ran.push("done");
    return undefined;
  },
  async do({ id }: { id: string }) {
    ran.push("do");
    return { id };
  },
};
const borrowBook = defineTool({
  ...acting,
  name: "borrow_book",
  kind: "acts",
});
/** One that doesn't say whether it reads or acts, past its types. */
const unsaid = { ...acting, name: "unsaid" } as unknown as AnyTool<unknown>;

function keyPair() {
  return generateKeyPairSync("ec", {
    namedCurve: "P-256",
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

const auth0 = await fakeAuth0("auth.example");
const shell = keyPair();
const gateway = keyPair();
const auth = createAuth({
  name: "library",
  role: { kind: "app", shellUrl: "https://shell.example" },
  url: "https://library.example",
  stage: "qa",
  auth0: { domain: "auth.example", shellClientId: "shell-client" },
  client: {
    clientId: "library-client",
    clientSecret: "library-secret",
    cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
  },
  signOutRecord: { name: "sign-out-record" },
  record: { hasEnded: async () => false, end: async () => {} },
  credential: { publicKeys: JSON.stringify([shell.publicKey]) },
  gatewayCredential: {
    publicKeys: JSON.stringify([gateway.publicKey]),
    audience,
    clientId,
  },
  customFetch: auth0.customFetch,
});

const addressed = { stage: "qa", app: "library" };
const shells = async () =>
  signCredential({
    ...addressed,
    privateKey: shell.privateKey,
    idToken: await auth0.idToken("shell-client", alice, "sid-1"),
  });
const gateways = async () =>
  signGatewayCredential({
    ...addressed,
    privateKey: gateway.privateKey,
    accessToken: await auth0.accessToken(alice, { audience, clientId }),
  });

const logCall = vi.fn();

function cookiesFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
}

/** Runs the Tool `name` on book 7, with `call`'s step, by `credential`. */
async function run(
  name: string,
  credential: string,
  call: Record<string, unknown> = {},
  checkCredential: (
    credential: string,
  ) => Promise<CheckedCredential> = auth.checkCredential,
) {
  const endpoints = toolEndpoints<unknown>({
    slug: "library",
    tools: [getBook, borrowBook, unsaid],
    checkCredential,
    context: () => undefined,
    logCall,
  });
  const pages = () => {
    throw new Error("A tool endpoint was taken for a page.");
  };
  const server = appServer({
    middleware: [
      endpoints.signIn(pages),
      (({ context }, next) => {
        context.set(
          fgaContext,
          fakeAsker({ "app:library": ["can_use_tools"] }),
        );
        return next();
      }) satisfies Parameters<typeof endpoints.signIn>[0],
      endpoints.gate(pages),
    ],
    loader: () => null,
    list: endpoints.list.loader,
    run: endpoints.run.action,
  });
  const response = await server(
    new Request(`https://library.example/tools/${name}`, {
      method: "POST",
      headers: { [credentialHeader]: credential },
      body: JSON.stringify({ input: { id: "7" }, ...call }),
    }),
  );
  return { status: response.status, body: (await response.json()) as unknown };
}

const propose: ToolCall = { step: "propose" };
const doIt: ToolCall = { step: "do", key: "01KEY", fingerprint: "7" };

const refusal = {
  status: 200,
  body: { refusal: { reason: "invalid_call", message: expect.any(String) } },
};

beforeEach(() => {
  ran.length = 0;
  logCall.mockClear();
});

describe("the gateway's credential", () => {
  it("runs a Tool that reads", async () => {
    expect(await run("get_book", await gateways())).toEqual({
      status: 200,
      body: { result: { id: "7" } },
    });
  });

  it.each([
    ["one that acts, with no step", "borrow_book", {}],
    ["one that acts, at its propose step", "borrow_book", propose],
    ["one that acts, at its do step", "borrow_book", doIt],
    ["one that doesn't say, with no step", "unsaid", {}],
    ["one that doesn't say, at a propose step", "unsaid", propose],
    ["one that doesn't say, at a do step", "unsaid", doIt],
    ["one that says it reads, at a propose step", "get_book", propose],
    ["one that says it reads, at a do step", "get_book", doIt],
  ])("is refused %s, and nothing of it runs", async (_, name, call) => {
    expect(await run(name, await gateways(), { ...call })).toEqual(refusal);
    expect(ran).toEqual([]);
    expect(logCall).toHaveBeenCalledWith(
      expect.objectContaining({ tool: name, outcome: "invalid_call" }),
    );
  });

  it("can't pass for the Shell's by anything the call says", async () => {
    const claims = { from: "shell", sid: "sid-1", mayAct: true };
    expect(
      await run("borrow_book", await gateways(), { ...doIt, ...claims }),
    ).toEqual(refusal);
    expect(ran).toEqual([]);
  });
});

describe("the Shell's credential, at the same App", () => {
  it("runs a Tool that acts, at either step", async () => {
    expect(await run("borrow_book", await shells(), { ...propose })).toEqual({
      status: 200,
      body: {
        proposal: {
          action: "Borrow a book",
          summary: "Book 7",
          fingerprint: "7",
        },
      },
    });
    expect(await run("borrow_book", await shells(), { ...doIt })).toEqual({
      status: 200,
      body: { result: { id: "7" } },
    });
  });

  it("runs a Tool with no Origin, which the App's own sign-in needs of a Session, even beside a Session's cookie", async () => {
    const login = await auth.handler(
      new Request("https://library.example/auth/login?returnTo=%2F"),
    );
    const callback = await auth.handler(
      new Request(auth0.authorize(login.headers.get("Location")!, alice), {
        headers: { Cookie: cookiesFrom(login) },
      }),
    );
    const Cookie = cookiesFrom(callback);
    const endpoints = toolEndpoints<unknown>({
      slug: "library",
      tools: [getBook],
      checkCredential: auth.checkCredential,
      context: () => undefined,
      logCall,
    });
    const server = appServer({
      middleware: [
        endpoints.signIn(auth.middleware),
        (({ context }, next) => {
          context.set(
            fgaContext,
            fakeAsker({ "app:library": ["can_use_tools"] }),
          );
          return next();
        }) satisfies Parameters<typeof endpoints.signIn>[0],
        endpoints.gate((_, next) => next()),
      ],
      loader: () => null,
      list: endpoints.list.loader,
      run: endpoints.run.action,
    });
    const post = (path: string, headers: Record<string, string>) =>
      server(
        new Request(`https://library.example${path}`, {
          method: "POST",
          headers,
          body: JSON.stringify({ input: { id: "7" } }),
        }),
      );

    for (const cookie of [undefined, Cookie]) {
      const response = await post("/tools/get_book", {
        [credentialHeader]: await shells(),
        ...(cookie && { Cookie: cookie }),
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ result: { id: "7" } });
    }
    // The same Session's own POST, to a page, is refused.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await post("/books", { Cookie })).status).toBe(403);
    warn.mockRestore();
  });

  it("runs a Tool that reads, whatever step it's sent", async () => {
    expect(await run("get_book", await shells(), { ...propose })).toEqual({
      status: 200,
      body: { result: { id: "7" } },
    });
  });
});

describe("a credential whose check doesn't say it's the Shell's", () => {
  const user = { id: alice.sub, name: alice.name, email: alice.email };

  it.each<[string, CheckedCredential]>([
    ["it names no Session", { kind: "user", user }],
    [
      "it says it's the gateway's, though it names a Session",
      { kind: "user", user, sid: "sid-1", from: "gateway" },
    ],
  ])("only reads: %s", async (_, checked) => {
    const check = async () => checked;

    expect(await run("borrow_book", "any", { ...doIt }, check)).toEqual(
      refusal,
    );
    expect(ran).toEqual([]);
    expect(await run("get_book", "any", {}, check)).toMatchObject({
      body: { result: { id: "7" } },
    });
  });
});
