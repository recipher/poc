import type { Client } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";

import { emailClaim } from "@poc/auth/core/email-claim";

import { alice, frontDoor, issuer, protocols, resource } from "./testing.ts";

const challenge =
  'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp", scope="read:tools"';

/** A bare MCP request, as an External agent's first is. */
const initialize = (token?: string): RequestInit => ({
  method: "POST",
  headers: {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(token && { authorization: `Bearer ${token}` }),
  },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "0.0.0" },
    },
  }),
});

describe("an External agent with a good token", () => {
  it.each(Object.keys(protocols) as (keyof typeof protocols)[])(
    "connects in the %s protocol, and is offered Tools and nothing else",
    async (protocol) => {
      const { auth0, connect } = await frontDoor();

      const { client } = await connect(await auth0.token(), protocol);

      expect(client.getNegotiatedProtocolVersion()).toBe(
        protocol === "current" ? "2026-07-28" : "2025-11-25",
      );
      // Tools are all the gateway offers, and it holds no stream open to say
      // their list changed.
      expect(client.getServerCapabilities()).toEqual({ tools: {} });
    },
  );

  it("is taken when the token is for other audiences too", async () => {
    const { auth0, request } = await frontDoor();
    const token = await auth0.token({ aud: [resource, `${issuer}userinfo`] });

    expect((await request("/mcp", initialize(token))).status).toBe(200);
  });
});

describe("a call without a good token", () => {
  const now = () => Math.floor(Date.now() / 1000);

  it.each([
    ["no token", "missing", () => undefined],
    ["one that isn't a token", "invalid", () => "nonsense"],
    [
      "an expired one",
      "expired",
      (auth0) => auth0.token({ iat: now() - 700, exp: now() - 100 }),
    ],
    [
      "one that never expires",
      "claims",
      (auth0) => auth0.token({ exp: undefined }),
    ],
    [
      "one Auth0 didn't sign",
      "invalid",
      (auth0) => auth0.token({}, { forged: true }),
    ],
    [
      "one from another issuer",
      "claims",
      (auth0) => auth0.token({ iss: "https://other.example.com/" }),
    ],
    [
      "one for another audience",
      "claims",
      (auth0) => auth0.token({ aud: "https://mcp.example.com/other" }),
    ],
    [
      "one that names no User",
      "claims",
      (auth0) => auth0.token({ sub: undefined }),
    ],
    [
      "one without the permission",
      "scope",
      (auth0) => auth0.token({ scope: "offline_access read:tools2" }),
    ],
    [
      "one with no permissions",
      "scope",
      (auth0) => auth0.token({ scope: undefined }),
    ],
  ] satisfies [
    string,
    string,
    (
      auth0: Awaited<ReturnType<typeof frontDoor>>["auth0"],
    ) => Promise<string> | string | undefined,
  ][])("is refused with %s", async (_, reason, tokenFrom) => {
    const { auth0, request, logged } = await frontDoor();
    const token = await tokenFrom(auth0);

    const response = await request("/mcp", initialize(token));

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(challenge);
    expect(logged).toEqual([{ event: "token_refused", reason }]);
  });

  it("isn't told to sign in again when Auth0's keys can't be read", async () => {
    const { auth0, request, logged } = await frontDoor();
    const token = await auth0.token();
    auth0.down = true;

    const response = await request("/mcp", initialize(token));

    expect(response.status).toBe(503);
    expect(response.headers.has("www-authenticate")).toBe(false);
    expect(logged).toEqual([
      { event: "token_unchecked", reason: "keys_unavailable" },
    ]);
  });
});

describe("who may call a Tool", () => {
  const call = (client: Client) =>
    client.callTool({ name: "worker_find_workers", arguments: {} });
  const answered = { content: [{ text: expect.stringContaining("total") }] };
  const refusal = (text: RegExp) => ({
    isError: true,
    content: [{ type: "text", text: expect.stringMatching(text) }],
  });

  describe.each(Object.keys(protocols) as (keyof typeof protocols)[])(
    "in the %s protocol",
    (protocol) => {
      it("is a User on the list", async () => {
        const { auth0, connect, fga, logged } = await frontDoor();
        const { client } = await connect(await auth0.token(), protocol);

        expect(await call(client)).toMatchObject(answered);

        expect(fga.asked).toEqual([alice.email]);
        expect(logged.at(-1)).toMatchObject({ outcome: "result" });
      });

      it("isn't anyone else, who connects but is told why each call is refused", async () => {
        const { auth0, apps, connect, fga, logged } = await frontDoor();
        fga.listed = [];

        const { client } = await connect(await auth0.token(), protocol);

        expect((await client.listTools()).tools).not.toEqual([]);
        expect(await call(client)).toMatchObject(refusal(/isn't on the list/));
        expect(apps.calls).toEqual([]);
        expect(logged.at(-1)).toMatchObject({ outcome: "not_listed" });
      });
    },
  );

  it("is asked on every call, so taking a User off the list stops the next", async () => {
    const { auth0, connect, fga } = await frontDoor();
    const { client } = await connect(await auth0.token());
    expect(await call(client)).toMatchObject(answered);

    fga.listed = [];
    expect(await call(client)).toMatchObject(refusal(/isn't on the list/));

    fga.listed = [alice.email];
    expect(await call(client)).toMatchObject(answered);
  });

  it("is nobody while FGA doesn't answer, listed or not", async () => {
    const { auth0, connect, fga, logged } = await frontDoor();
    const { client } = await connect(await auth0.token());
    fga.down = true;

    expect(await call(client)).toMatchObject(refusal(/[Tt]ry again/));
    expect(logged).toMatchObject([{ outcome: "fga_unavailable" }]);
    expect(auth0.swaps).toEqual([]);
  });

  it.each([
    ["no email", undefined],
    ["an empty email", ""],
    ["an email that isn't text", [alice.email]],
    ["an email FGA can't know", "a#b@example.com"],
  ])("isn't a User whose token carries %s", async (_, email) => {
    const { auth0, connect, fga, logged } = await frontDoor();
    const { client } = await connect(
      await auth0.token({ [emailClaim]: email }),
    );

    expect(await call(client)).toMatchObject(refusal(/email/));
    expect(fga.asked).toEqual([]);
    expect(logged).toMatchObject([{ outcome: "no_email" }]);
  });
});

describe("the protected-resource metadata", () => {
  it.each([
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-protected-resource",
  ])("is at %s, for anyone", async (path) => {
    const { request } = await frontDoor();

    const response = await request(path);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      resource: "https://mcp.example.com/mcp",
      authorization_servers: ["https://auth.example.com/"],
      scopes_supported: ["read:tools"],
      bearer_methods_supported: ["header"],
    });
  });

  it("is all there is besides the address itself", async () => {
    const { request } = await frontDoor();

    expect((await request("/")).status).toBe(404);
    expect((await request("/mcp/other")).status).toBe(404);
  });
});
