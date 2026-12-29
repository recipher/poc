// The gateway's test harness: its HTTP front door, with a fake Auth0 behind
// it that signs real tokens, and the MCP SDK's own client in front.
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import {
  decodeJwt,
  exportJWK,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
  type JWTPayload,
  jwtVerify,
  SignJWT,
} from "jose";
import { expect } from "vitest";
import { z } from "zod";

import { emailClaim } from "@poc/auth/core/email-claim";
import { platform, userObject } from "@poc/fga";
import { fakeAsker } from "@poc/fga/testing";
import { gatewayCredentialCheck } from "@poc/auth/core/gateway-credential";
import {
  maintenanceReader,
  type MaintenanceSwitch,
} from "@poc/auth/maintenance";
import { defineTool, notFound } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";

import type { CallCounter } from "./call-counter.ts";
import { createGateway, type GatewayOptions } from "./gateway.ts";
import type { LogLine } from "./log.ts";

/** The address a User enters: the gateway's resource. */
export const resource = "https://mcp.example.com/mcp";
const auth0Domain = "auth.example.com";
export const issuer = `https://${auth0Domain}/`;
export const shellUrl = "https://platform.example.com";
const stage = "test";

/** The gateway at Auth0. */
const auth = {
  clientId: "gateway",
  clientSecret: "gateway-secret",
  audience: "https://tools.example.com",
};

/** The User a token is for, unless a test says otherwise. */
export const alice = { sub: "auth0|alice", email: "alice@example.com" };

/**
 * Auth0 as the gateway reaches it: its published keys, the access tokens it
 * signs, and the swap of one for the Apps' own. `down` stands for an outage.
 */
export async function fakeAuth0() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const stranger = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "key", alg: "RS256" };

  const sign = (claims: JWTPayload, key = privateKey) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "key" })
      .sign(key);

  const auth0 = {
    down: false,
    /** Every token swapped, oldest first, and what it was swapped for. */
    swaps: [] as { from: string; to: string }[],
    /** How long a swapped token is good for, in seconds. */
    swappedSeconds: 600,
    /** What a swap answers in place of a token. */
    refuseSwap: undefined as (() => Response | Promise<Response>) | undefined,

    fetch: (async (input, init) => {
      const request = new Request(input, init);
      if (auth0.down) throw new TypeError("fetch failed");
      if (request.url === `${issuer}.well-known/jwks.json`) {
        return Response.json({ keys: [jwk] });
      }
      if (request.url === `${issuer}oauth/token`) {
        return auth0.swap(new URLSearchParams(await request.text()));
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch,

    /** An on-behalf-of exchange, as Auth0 takes one from the gateway. */
    async swap(form: URLSearchParams): Promise<Response> {
      if (auth0.refuseSwap) return auth0.refuseSwap();
      const { subject_token: from, ...asked } = Object.fromEntries(form);
      const accessToken = "urn:ietf:params:oauth:token-type:access_token";
      expect(asked).toEqual({
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        client_id: auth.clientId,
        client_secret: auth.clientSecret,
        subject_token_type: accessToken,
        requested_token_type: accessToken,
        audience: auth.audience,
        scope: "read:tools",
      });
      const { payload } = await jwtVerify(from, publicKey, {
        audience: resource,
      });
      const now = Math.floor(Date.now() / 1000);
      const to = await sign({
        iss: issuer,
        aud: auth.audience,
        sub: payload.sub,
        azp: auth.clientId,
        scope: "read:tools",
        [emailClaim]: payload[emailClaim],
        jti: String(auth0.swaps.length),
        iat: now,
        exp: now + auth0.swappedSeconds,
      });
      auth0.swaps.push({ from, to });
      return Response.json({ access_token: to, token_type: "Bearer" });
    },

    /**
     * An access token for the gateway, good for 10 minutes, as Auth0 gives
     * Claude for Alice. `claims` replaces its claims, or takes one out by
     * `undefined`; `forged` signs it with a key that isn't Auth0's.
     */
    async token(claims: JWTPayload = {}, { forged = false } = {}) {
      const now = Math.floor(Date.now() / 1000);
      return sign(
        {
          iss: issuer,
          aud: resource,
          sub: alice.sub,
          azp: "claude",
          scope: "read:tools offline_access",
          [emailClaim]: alice.email,
          iat: now,
          exp: now + 600,
          ...claims,
        },
        forged ? stranger.privateKey : privateKey,
      );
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

/** Counts calls and requests in memory, as the table does. */
export function fakeCallCounter(): CallCounter {
  const counts = new Map<string, number>();
  return async (sub, minute, kind = "calls") => {
    const key = `${sub} ${minute} ${kind}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts.get(key)!;
  };
}

/** An App's one Tool that finds records, each with a link. */
const finds = (what: string, link: string) =>
  defineTool({
    name: `find_${what}`,
    description: `Finds ${what}.`,
    kind: "reads",
    input: z.object({ query: z.string().optional() }),
    output: z.object({
      total: z.number(),
      found: z.array(z.object({ name: z.string(), link: z.string() })),
    }),
    run: async ({ query = "" }) =>
      query === "nobody"
        ? notFound("record")
        : { total: 1, found: [{ name: `The ${query}`, link }] },
  });

/**
 * The Apps' Tools in memory: Worker, which can also do something, Account
 * and Holidays, whose Tool carries Holidays' data.
 */
export function fakeApps() {
  return fakeAppTools({
    worker: {
      tools: [
        finds("workers", "/worker/workers/1"),
        defineTool({
          name: "archive_worker",
          description: "Archives a Worker.",
          kind: "acts",
          action: "Archive",
          input: z.object({}),
          output: z.object({}),
          propose: async () => ({ summary: "Archive", fingerprint: "1" }),
          done: async () => undefined,
          do: async () => ({}),
        }),
      ],
    },
    account: { tools: [finds("accounts", "/account/accounts/1")] },
    holidays: {
      tools: [{ ...finds("holidays", "/holidays/1"), carriesHolidays: true }],
    },
  });
}

/** The two protocol versions the gateway serves, by what Claude calls first. */
export const protocols = {
  current: { pin: "2026-07-28" },
  previous: "legacy",
} as const;

/** The gateway with its fakes, and every line it logged. */
export async function frontDoor(options: Partial<GatewayOptions> = {}) {
  const auth0 = await fakeAuth0();
  const fga = fakeFga();
  const apps = fakeApps();
  const key = await generateKeyPair("ES256", { extractable: true });
  const logged: LogLine[] = [];
  const maintenance: MaintenanceSwitch = {};
  const gateway = createGateway({
    resource,
    issuer,
    fetch: auth0.fetch,
    asker: fga.asker,
    countCall: fakeCallCounter(),
    log: (line) => logged.push(line),
    maintenance: maintenanceReader({
      fetch: async () => JSON.stringify(maintenance),
    }),
    auth,
    signer: { privateKey: await exportPKCS8(key.privateKey), stage },
    shellUrl,
    apps: ["worker", "account", "holidays"],
    client: apps,
    ...options,
  });
  const publicKeys = JSON.stringify([await exportSPKI(key.publicKey)]);

  return {
    auth0,
    fga,
    apps,
    /** The Maintenance switch, which the gateway reads at most every 30 s. */
    maintenance,
    logged,
    /** Who a call's credential proves to its App, by the App's own check. */
    provedBy: ({ app, credential }: { app: string; credential: string }) =>
      gatewayCredentialCheck({
        app,
        stage,
        auth0Domain,
        link: { publicKeys, audience: auth.audience, clientId: auth.clientId },
        customFetch: auth0.fetch,
      })(credential),
    /** The Auth0 token a credential carries. */
    tokenIn: (credential: string) => decodeJwt(credential).access_token,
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
