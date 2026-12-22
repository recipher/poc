import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { RequestListener } from "node:http";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  dynamoImpersonationRecord,
  managementUserLookup,
} from "@poc/auth/core/impersonation";
import { dynamoSignOutRecord } from "@poc/auth/core/sign-out-record";

import { signInAt } from "./browser.ts";
import { ensureCertificate } from "./certificate.ts";
import { createStub, lookupClient } from "./stub.ts";

// The stub on https with its own certificate, which the tests trust, reached
// as the Apps reach it, through `@poc/auth`'s own adapters.
let server: Server;
let host: string;
let url: string;
const blocked = new Set(["carol"]);

beforeAll(async () => {
  const { keyFile, certificateFile } = await ensureCertificate(
    join(tmpdir(), "poc-stub-test-certificate"),
  );
  setDefaultCACertificates([
    ...getCACertificates("default"),
    readFileSync(certificateFile, "utf8"),
  ]);
  // Made once the server's port, so the stub's URL, is known.
  let listener: RequestListener = () => {};
  server = createServer(
    { key: readFileSync(keyFile), cert: readFileSync(certificateFile) },
    (req, res) => listener(req, res),
  );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  host = `localhost:${(server.address() as AddressInfo).port}`;
  url = `https://${host}`;
  // oidc-provider warns of the in-memory store and the signing keys it comes
  // with, which the stub uses on purpose.
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  listener = createStub({
    url,
    clients: [
      {
        clientId: "app",
        clientSecret: "app-secret",
        redirectUris: ["http://app.localhost/auth/callback"],
        postLogoutRedirectUris: ["http://app.localhost/"],
      },
    ],
    users: {
      alice: { name: "Alice Martin", email: "alice@example.com" },
      bob: { name: "Bob Okafor", email: "bob@example.com" },
      carol: { name: "Carol Diaz", email: "carol@example.com" },
    },
    isBlocked: (id) => blocked.has(id),
    externalAgents: {
      gateway: "http://localhost/mcp",
      scope: "read:tools",
      emailClaim: "https://example.com/email",
      swap: {
        clientId: "gateway",
        clientSecret: "gateway-secret",
        audience: "https://tools.example.com",
      },
      clients: [
        {
          clientId: "https://claude.example.com/client",
          redirectUris: ["https://claude.example.com/callback"],
        },
      ],
    },
  }).listener;
  expect(warn.mock.calls.map(([message]) => String(message))).toEqual([
    expect.stringContaining("development-only in-memory adapter"),
    expect.stringContaining("development-only signing keys"),
  ]);
  warn.mockRestore();
  process.env.AWS_ENDPOINT_URL_DYNAMODB = url;
  process.env.AWS_REGION = "eu-west-2";
  process.env.AWS_ACCESS_KEY_ID = "test";
  process.env.AWS_SECRET_ACCESS_KEY = "test";
});

afterAll(() => {
  server.close();
});

describe("the sign-out record", () => {
  it("holds a Session once it's signed out", async () => {
    const record = dynamoSignOutRecord({ name: "poc-test-SignOutRecord" });

    expect(await record.hasEnded("sid-1")).toBe(false);
    await record.end("sid-1");
    expect(await record.hasEnded("sid-1")).toBe(true);
    expect(await record.hasEnded("sid-2")).toBe(false);
  });
});

describe("the Impersonation record", () => {
  const alice = {
    id: "alice",
    name: "Alice Martin",
    email: "alice@example.com",
  };

  it("holds the Impersonated User until it ends", async () => {
    const record = dynamoImpersonationRecord({
      name: "poc-test-ImpersonationTable",
    });

    expect(await record.read("sid-3")).toBeUndefined();
    await record.start("sid-3", alice);
    expect(await record.read("sid-3")).toEqual(alice);
    await record.end("sid-3");
    expect(await record.read("sid-3")).toBeUndefined();
  });

  it("reads only the id, name and email of a record holding roles", async () => {
    // An item as deploy A wrote it, its User still holding their roles.
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.0",
        "X-Amz-Target": "DynamoDB_20120810.PutItem",
      },
      body: JSON.stringify({
        TableName: "poc-test-ImpersonationTable",
        Item: {
          sid: { S: "sid-5" },
          user: { S: JSON.stringify({ ...alice, roles: ["Administrator"] }) },
          expiresAt: { N: "4102444800" },
        },
      }),
    });
    expect(response.ok).toBe(true);

    const record = dynamoImpersonationRecord({
      name: "poc-test-ImpersonationTable",
    });
    expect(await record.read("sid-5")).toStrictEqual(alice);
  });

  it("is a table apart from the sign-out record", async () => {
    const impersonations = dynamoImpersonationRecord({
      name: "poc-test-ImpersonationTable",
    });
    await impersonations.start("sid-4", alice);

    const signOuts = dynamoSignOutRecord({ name: "poc-test-SignOutRecord" });
    expect(await signOuts.hasEnded("sid-4")).toBe(false);
  });
});

describe("the Impersonation lookup", () => {
  it("finds the stub's Users by email", async () => {
    const lookup = managementUserLookup({
      domain: host,
      ...lookupClient,
    });

    expect(
      await lookup.byEmail(["Alice@example.com", "carol@example.com", "x@y.z"]),
    ).toEqual([
      {
        email: "Alice@example.com",
        user: {
          id: "alice",
          name: "Alice Martin",
          email: "alice@example.com",
          blocked: false,
        },
      },
      {
        email: "carol@example.com",
        user: {
          id: "carol",
          name: "Carol Diaz",
          email: "carol@example.com",
          blocked: true,
        },
      },
      { email: "x@y.z", user: undefined },
    ]);
  });

  it("refuses another client's secret", async () => {
    const lookup = managementUserLookup({
      domain: host,
      clientId: lookupClient.clientId,
      clientSecret: "wrong",
    });

    await expect(lookup.byEmail(["alice@example.com"])).rejects.toThrow(/401/);
  });
});

describe("signing in", () => {
  it("is at Auth0's paths", async () => {
    const response = await fetch(`${url}/.well-known/openid-configuration`);
    const configuration = await response.json();

    expect(configuration).toMatchObject({
      issuer: `${url}/`,
      authorization_endpoint: `${url}/authorize`,
      token_endpoint: `${url}/oauth/token`,
      end_session_endpoint: `${url}/oidc/logout`,
    });
  });

  it("signs a test's browser in as one of its Users, by `sid`", async () => {
    const response = await fetch(`${url}/__test/session`, {
      method: "POST",
      body: JSON.stringify({ user: "bob" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sid: expect.any(String) });
  });

  it("knows only its own Users", async () => {
    const response = await fetch(`${url}/__test/session`, {
      method: "POST",
      body: JSON.stringify({ user: "mallory" }),
    });

    expect(response.status).toBe(400);
  });
});

describe("signing an External agent in", () => {
  const verifier = "v".repeat(43);

  /** Where an MCP client sends the User, asking for the gateway's token. */
  function authorizeUrl(params: Record<string, string> = {}) {
    const query = new URLSearchParams({
      client_id: "https://claude.example.com/client",
      redirect_uri: "https://claude.example.com/callback",
      response_type: "code",
      scope: "read:tools offline_access",
      resource: "http://localhost/mcp",
      prompt: "consent",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      ...params,
    });
    return new URL(`${url}/authorize?${query}`);
  }

  async function token(params: Record<string, string>) {
    const response = await fetch(`${url}/oauth/token`, {
      method: "POST",
      body: new URLSearchParams({
        client_id: "https://claude.example.com/client",
        ...params,
      }),
    });
    expect(response.status).toBe(200);
    return (await response.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
  }

  const claims = (jwt: string) =>
    JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());

  it("says at both well-known paths that it takes a client's document as its id", async () => {
    for (const path of ["oauth-authorization-server", "openid-configuration"]) {
      const response = await fetch(`${url}/.well-known/${path}`);

      expect(await response.json()).toMatchObject({
        issuer: `${url}/`,
        client_id_metadata_document_supported: true,
        token_endpoint_auth_methods_supported: expect.arrayContaining(["none"]),
        scopes_supported: expect.arrayContaining(["offline_access"]),
      });
    }
  });

  it("gives it a 10-minute token for the gateway, naming the User and their email, and renews it", async () => {
    const callback = await signInAt(authorizeUrl(), "alice");
    const first = await token({
      grant_type: "authorization_code",
      code: callback.searchParams.get("code")!,
      redirect_uri: "https://claude.example.com/callback",
      code_verifier: verifier,
    });

    const expected = {
      iss: `${url}/`,
      aud: "http://localhost/mcp",
      sub: "alice",
      azp: "https://claude.example.com/client",
      scope: "read:tools",
      "https://example.com/email": "alice@example.com",
    };
    expect(first.expires_in).toBe(600);
    expect(claims(first.access_token)).toMatchObject(expected);

    const next = await token({
      grant_type: "refresh_token",
      refresh_token: first.refresh_token,
    });
    expect(next.refresh_token).not.toBe(first.refresh_token);
    expect(claims(next.access_token)).toMatchObject(expected);
  });

  it("goes on renewing it once the User has signed out", async () => {
    const cookies = new Map<string, string>();
    const callback = await signInAt(authorizeUrl(), "alice", cookies);
    const first = await token({
      grant_type: "authorization_code",
      code: callback.searchParams.get("code")!,
      redirect_uri: "https://claude.example.com/callback",
      code_verifier: verifier,
    });
    const cookie = () =>
      [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

    const asked = await fetch(`${url}/oidc/logout?client_id=app`, {
      headers: { cookie: cookie() },
    });
    const xsrf = /name="xsrf" value="([^"]+)"/.exec(await asked.text())![1];
    const signedOut = await fetch(`${url}/oidc/logout/confirm`, {
      method: "POST",
      headers: { cookie: cookie() },
      body: new URLSearchParams({ xsrf, logout: "yes" }),
      redirect: "manual",
    });
    expect(signedOut.status).toBe(303);

    const next = await token({
      grant_type: "refresh_token",
      refresh_token: first.refresh_token,
    });
    expect(claims(next.access_token)).toMatchObject({ sub: "alice" });
  });

  it("gives a token for nothing but the gateway, and to no package", async () => {
    const elsewhere = await signInAt(
      authorizeUrl({ resource: "http://localhost/other" }),
      "alice",
    );
    expect(elsewhere.searchParams.get("error")).toBe("invalid_target");

    const app = await signInAt(
      authorizeUrl({
        client_id: "app",
        redirect_uri: "http://app.localhost/auth/callback",
      }),
      "alice",
    );
    expect(app.searchParams.get("error")).toBe("invalid_target");
  });

  describe("the gateway's swap of its token", () => {
    /** Claude's token for alice, by signing her in. */
    async function agentToken() {
      const callback = await signInAt(authorizeUrl(), "alice");
      const { access_token } = await token({
        grant_type: "authorization_code",
        code: callback.searchParams.get("code")!,
        redirect_uri: "https://claude.example.com/callback",
        code_verifier: verifier,
      });
      return access_token;
    }

    /** The exchange as the gateway asks for it, but for `params`. */
    const swap = (from: string, params: Record<string, string> = {}) =>
      fetch(`${url}/oauth/token`, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
          client_id: "gateway",
          client_secret: "gateway-secret",
          subject_token: from,
          subject_token_type: "urn:ietf:params:oauth:token-type:access_token",
          requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
          audience: "https://tools.example.com",
          scope: "read:tools",
          ...params,
        }),
      });

    it("gives a 10-minute one for the Apps, naming the same User and their email", async () => {
      const response = await swap(await agentToken());

      expect(response.status).toBe(200);
      const { access_token, expires_in } = (await response.json()) as {
        access_token: string;
        expires_in: number;
      };
      expect(expires_in).toBe(600);
      expect(claims(access_token)).toMatchObject({
        iss: `${url}/`,
        aud: "https://tools.example.com",
        sub: "alice",
        azp: "gateway",
        scope: "read:tools",
        "https://example.com/email": "alice@example.com",
      });
    });

    it("is refused for a token it didn't give, another API, a wrong secret, or a token already swapped", async () => {
      const good = await agentToken();
      const { access_token: swapped } = (await (await swap(good)).json()) as {
        access_token: string;
      };

      expect((await swap(`${good}x`)).status).toBe(400);
      expect((await swap(swapped)).status).toBe(400);
      expect(
        (await swap(good, { audience: "https://other.example.com" })).status,
      ).toBe(400);
      expect((await swap(good, { client_secret: "wrong" })).status).toBe(401);
    });

    it("is refused once the User is blocked", async () => {
      const good = await agentToken();
      blocked.add("alice");
      try {
        const response = await swap(good);

        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ error: "access_denied" });
      } finally {
        blocked.delete("alice");
      }
    });
  });

  it("refuses a blocked User", async () => {
    const callback = await signInAt(authorizeUrl(), "carol");

    expect(callback.searchParams.get("error")).toBe("unauthorized");
  });
});
