// The gateway's test harness: its HTTP front door, with a fake Auth0 behind
// it that signs real tokens, and the MCP SDK's own client in front.
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { exportJWK, generateKeyPair, type JWTPayload, SignJWT } from "jose";

import { emailClaim } from "@poc/auth/core/email-claim";
import { platform, userObject } from "@poc/fga";
import { fakeAsker } from "@poc/fga/testing";

import { createGateway, type LogLine } from "./gateway.ts";

/** The address a User enters: the gateway's resource. */
export const resource = "https://mcp.example.com/mcp";
export const issuer = "https://auth.example.com/";

/** The User a token is for, unless a test says otherwise. */
export const alice = { sub: "auth0|alice", email: "alice@example.com" };

/**
 * Auth0 as the gateway reaches it: its published keys, and the access tokens
 * it signs. `down` stands for an outage.
 */
export async function fakeAuth0() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const stranger = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "key", alg: "RS256" };

  const auth0 = {
    down: false,

    fetch: (async (input, init) => {
      const { url } = new Request(input, init);
      if (auth0.down) throw new TypeError("fetch failed");
      return url === `${issuer}.well-known/jwks.json`
        ? Response.json({ keys: [jwk] })
        : new Response("Not found", { status: 404 });
    }) as typeof fetch,

    /**
     * An access token for the gateway, good for 10 minutes, as Auth0 gives
     * Claude for Alice. `claims` replaces its claims, or takes one out by
     * `undefined`; `forged` signs it with a key that isn't Auth0's.
     */
    async token(claims: JWTPayload = {}, { forged = false } = {}) {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({
        iss: issuer,
        aud: resource,
        sub: alice.sub,
        azp: "claude",
        scope: "read:tools offline_access",
        [emailClaim]: alice.email,
        iat: now,
        exp: now + 600,
        ...claims,
      })
        .setProtectedHeader({ alg: "RS256", kid: "key" })
        .sign(forged ? stranger.privateKey : privateKey);
    },
  };
  return auth0;
}

/**
 * FGA as the gateway asks it: the emails `listed` may use External agents,
 * and no one else. `down` stands for an outage, and `asked` is every email
 * it was asked about.
 */
function fakeFga() {
  const fga = {
    listed: [alice.email],
    down: false,
    asked: [] as string[],

    asker(email: string) {
      // As the real asker: it refuses an email FGA can't know.
      userObject(email);
      fga.asked.push(email);
      return fakeAsker(
        fga.listed.includes(email)
          ? { [platform]: ["can_use_external_agents"] }
          : {},
        { unavailable: fga.down },
      );
    },
  };
  return fga;
}

/** The two protocol versions the gateway serves, by what Claude calls first. */
export const protocols = {
  current: { pin: "2026-07-28" },
  previous: "legacy",
} as const;

/** The gateway with its fakes, and every line it logged. */
export async function frontDoor() {
  const auth0 = await fakeAuth0();
  const fga = fakeFga();
  const logged: LogLine[] = [];
  const gateway = createGateway({
    resource,
    issuer,
    fetch: auth0.fetch,
    asker: fga.asker,
    log: (line) => logged.push(line),
  });

  return {
    auth0,
    fga,
    logged,
    /** A plain HTTP request to the gateway, at a path of its host. */
    request: (path: string, init?: RequestInit) =>
      gateway(new Request(new URL(path, resource), init)),
    /**
     * An MCP client connected through the front door with `token`. Every
     * answer it got is in `answers`, as text.
     */
    async connect(token: string, protocol: keyof typeof protocols = "current") {
      const answers: string[] = [];
      const client = new Client(
        { name: "test", version: "0.0.0" },
        { versionNegotiation: { mode: protocols[protocol] } },
      );
      await client.connect(
        new StreamableHTTPClientTransport(new URL(resource), {
          requestInit: { headers: { authorization: `Bearer ${token}` } },
          fetch: async (input, init) => {
            const response = await gateway(new Request(input, init));
            answers.push(
              JSON.stringify([...response.headers]) +
                (await response.clone().text()),
            );
            return response;
          },
        }),
      );
      return { client, answers };
    },
  };
}
