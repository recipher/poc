// The e2e stand-in for Auth0: `oidc-provider`, set up to behave like Auth0
// for the packages' `auth0-server-js`. With it, the sign-out record and the
// Impersonation record (DynamoDB, `records.ts`) and the Impersonation lookup
// (Auth0's Management API, read-only, `lookup.ts`). Nothing test-only
// reaches the packages: tests drive it only through the browser and
// `/__test/*`. A suite builds its own stub on it, passing its clients and
// Users, and `answer` for anything more it fakes (ADR 0029).

import { readFileSync } from "node:fs";
import type { IncomingMessage, RequestListener } from "node:http";
import https from "node:https";

import Provider, {
  errors,
  interactionPolicy,
  type KoaContextWithOIDC,
} from "oidc-provider";

import { type LookupClient, lookup, lookupTokens } from "./lookup.ts";
import { dynamo, tables } from "./records.ts";

/** A User who signs in at the stub without a password. */
export interface StubUser {
  name: string;
  email: string;
}

/** An Auth0 client at the stub: a package, as `<Package>Auth`. */
export interface StubClient {
  clientId: string;
  clientSecret: string;
  /** Where it may sign in back to: each URL's `/auth/callback`. */
  redirectUris: string[];
  /** Where it may sign out back to. */
  postLogoutRedirectUris: string[];
}

/** An External agent at the stub (ADR 0101), as Auth0 imports Claude. */
export interface StubExternalAgent {
  /** The address of its published client document, as MCP clients use it. */
  clientId: string;
  redirectUris: string[];
}

/** What the stub needs to sign External agents in for the MCP gateway. */
export interface StubExternalAgents {
  /** The gateway's address: the one audience their tokens may have. */
  gateway: string;
  /** The one permission a token for it carries. */
  scope: string;
  /** The claim that carries the User's email in it. */
  emailClaim: string;
  clients: StubExternalAgent[];
  /**
   * The gateway's own client, which may swap their tokens for one meant for
   * `audience`, the Apps' tool endpoints.
   */
  swap: { clientId: string; clientSecret: string; audience: string };
}

export interface StubOptions {
  /** The stub's own URL, standing in for Auth0's domain: `https://host:port`. */
  url: string;
  clients: StubClient[];
  /** The Users, by id, which is their ID tokens' `sub`. */
  users: Record<string, StubUser>;
  /** The Impersonation lookup's client, {@link lookupClient} by default. */
  lookupClient?: LookupClient;
  /**
   * Whether a User is blocked, so the stub refuses to sign them in (and the
   * lookup says so). None are, by default.
   */
  isBlocked?: (id: string) => boolean;
  /** The External agents it signs in. None, by default. */
  externalAgents?: StubExternalAgents;
  /**
   * Anything more the suite fakes, asked before the stub's records, test
   * routes and sign-in form: true when it answered the request. Read the
   * body with {@link readBody}.
   */
  answer?: (ctx: StubContext) => Promise<boolean>;
}

/** A request to the stub, as Koa's context, which `answer` is given. */
export type StubContext = Parameters<Parameters<Provider["use"]>[0]>[0];

/** The Impersonation lookup's client at the stub, unless a suite picks one. */
export const lookupClient: LookupClient = {
  clientId: "poc-e2e-impersonation-lookup",
  clientSecret: "poc-e2e-impersonation-lookup-secret",
};

// Its cookies go with framed requests too: the packages are on http and the
// stub on https, which Chromium counts as cross-site.
const cookieOptions = {
  httpOnly: true,
  sameSite: "none",
  secure: true,
} as const;

const scope = "openid profile email";

/** An access token's life at the stub: `qa`'s, in seconds (`infra/lifetimes.ts`). */
const accessTokenSeconds = 10 * 60;

const tokenExchange = "urn:ietf:params:oauth:grant-type:token-exchange";
const accessTokenType = "urn:ietf:params:oauth:token-type:access_token";

const bodies = new WeakMap<IncomingMessage, Promise<string>>();

/** A request's body, read once, so each handler the stub asks may read it. */
export function readBody(ctx: { req: IncomingMessage }): Promise<string> {
  let body = bodies.get(ctx.req);
  if (!body) {
    body = (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of ctx.req) chunks.push(chunk as Buffer);
      return Buffer.concat(chunks).toString("utf8");
    })();
    bodies.set(ctx.req, body);
  }
  return body;
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
}

/** The claims of a token the stub signed, if it's a JWT. */
function claimsOf(
  token: string,
): { aud: string; sub: string; exp: number } | undefined {
  try {
    return JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    );
  } catch {
    return undefined;
  }
}

export interface Stub {
  provider: Provider;
  /** The stub as a request listener, for a server of the caller's. */
  listener: RequestListener;
}

/** Makes a stub for `options`' clients and Users. */
export function createStub(options: StubOptions): Stub {
  const {
    url,
    users,
    isBlocked = () => false,
    externalAgents,
    answer,
  } = options;

  function isUser(id: unknown): id is string {
    return typeof id === "string" && Object.hasOwn(users, id);
  }

  /**
   * Stub sessions (by `uid`) whose clients each need consent before they can
   * sign in silently, as Auth0's per-client consent does: set by a test with
   * `requireConsent`.
   */
  const requireConsent = new Set<string>();

  function isExternalAgent(clientId: string | undefined) {
    return externalAgents?.clients.some(
      (client) => client.clientId === clientId,
    );
  }

  /**
   * What a client's grant covers: a package's sign-in, and for an External
   * agent, the gateway and a refresh token too.
   */
  function addScopes(
    grant: InstanceType<Provider["Grant"]>,
    clientId: string | undefined,
  ) {
    grant.addOIDCScope(scope);
    if (externalAgents && isExternalAgent(clientId)) {
      grant.addOIDCScope("offline_access");
      grant.addResourceScope(externalAgents.gateway, externalAgents.scope);
    }
  }

  /**
   * Every client gets a grant without being asked. Auth0 does ask a User to
   * consent to an External agent, which the stub leaves out.
   */
  async function grantFor(ctx: KoaContextWithOIDC) {
    const { oidc } = ctx;
    const grant = new oidc.provider.Grant({
      clientId: oidc.client!.clientId,
      accountId: oidc.session!.accountId,
    });
    addScopes(grant, oidc.client!.clientId);
    await grant.save();
    return grant;
  }

  /**
   * oidc-provider's prompts, and first a refusal for a blocked User: Auth0
   * checks at every sign-in, silent or not, and sends the client back with
   * `unauthorized`. A silent one fails with it here; otherwise the
   * interaction below ends with it.
   */
  const policy = interactionPolicy.base();
  policy.add(
    new interactionPolicy.Prompt(
      { name: "blocked" },
      new interactionPolicy.Check(
        "user_blocked",
        "user is blocked",
        "unauthorized",
        (ctx) =>
          ctx.oidc.session?.accountId !== undefined &&
          isBlocked(ctx.oidc.session.accountId),
      ),
    ),
    0,
  );

  const provider = new Provider(`${url}/`, {
    clients: [
      ...options.clients.map((client) => ({
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uris: client.redirectUris,
        post_logout_redirect_uris: client.postLogoutRedirectUris,
        grant_types: ["authorization_code"],
        response_types: ["code" as const],
        token_endpoint_auth_method: "client_secret_post" as const,
      })),
      ...(externalAgents?.clients ?? []).map((client) => ({
        client_id: client.clientId,
        redirect_uris: client.redirectUris,
        // For an agent on the developer's own machine, whose callback is
        // on localhost.
        application_type: "native" as const,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code" as const],
        token_endpoint_auth_method: "none" as const,
      })),
      ...(externalAgents
        ? [
            {
              client_id: externalAgents.swap.clientId,
              client_secret: externalAgents.swap.clientSecret,
              redirect_uris: [],
              grant_types: [tokenExchange],
              response_types: [],
              token_endpoint_auth_method: "client_secret_post" as const,
            },
          ]
        : []),
    ],
    // Auth0's paths.
    routes: {
      authorization: "/authorize",
      token: "/oauth/token",
      jwks: "/.well-known/jwks.json",
      end_session: "/oidc/logout",
      userinfo: "/userinfo",
    },
    scopes: [
      ...["openid", "profile", "email"],
      ...(externalAgents ? ["offline_access"] : []),
    ],
    ...(externalAgents && {
      discovery: { client_id_metadata_document_supported: true },
    }),
    claims: {
      openid: ["sub"],
      profile: ["name"],
      email: ["email", "email_verified"],
    },
    // Name and email in the ID token, as Auth0 puts them.
    conformIdTokenClaims: false,
    cookies: { long: cookieOptions, short: cookieOptions },
    // Only an External agent's client may have one. It outlives the Session,
    // as a Connection does (ADR 0102).
    issueRefreshToken: async (_ctx, client, code) =>
      client.grantTypeAllowed("refresh_token") &&
      code.scopes.has("offline_access"),
    expiresWithSession: async (_ctx, code) => !isExternalAgent(code.clientId),
    // As the Action on `qa` adds the email, to the gateway's tokens alone.
    async extraTokenClaims(_ctx, token) {
      if (!externalAgents || token.kind !== "AccessToken" || !token.aud) {
        return undefined;
      }
      return {
        // Auth0's name for the client, where oidc-provider has `client_id`.
        azp: token.clientId,
        [externalAgents.emailClaim]: users[token.accountId]?.email,
      };
    },
    features: {
      devInteractions: { enabled: false },
      resourceIndicators: {
        enabled: true,
        // A renewal needn't name the gateway again.
        useGrantedResource: async () => true,
        async getResourceServerInfo(_ctx, resource, client) {
          if (
            !externalAgents ||
            resource !== externalAgents.gateway ||
            !isExternalAgent(client.clientId)
          ) {
            throw new errors.InvalidTarget();
          }
          return {
            scope: externalAgents.scope,
            audience: externalAgents.gateway,
            accessTokenTTL: accessTokenSeconds,
            accessTokenFormat: "jwt",
            jwt: { sign: { alg: "RS256" } },
          };
        },
      },
      rpInitiatedLogout: {
        enabled: true,
        // Auth0 signs out without asking.
        async logoutSource(ctx, form) {
          ctx.body = `<!doctype html><html><body>${form.replace(
            "</form>",
            '<input type="hidden" name="logout" value="yes"/></form>',
          )}<script>document.forms[0].submit()</script></body></html>`;
        },
      },
    },
    async findAccount(_ctx, sub) {
      if (!isUser(sub)) return undefined;
      const user = users[sub];
      return {
        accountId: sub,
        async claims() {
          return {
            sub,
            name: user.name,
            email: user.email,
            email_verified: true,
          };
        },
      };
    },
    async loadExistingGrant(ctx) {
      const { oidc } = ctx;
      const grantId =
        oidc.result?.consent?.grantId ||
        oidc.session!.grantIdFor(oidc.client!.clientId);
      if (grantId) return oidc.provider.Grant.find(grantId);
      // No grant, so a silent sign-in fails with `consent_required`, until
      // this client signs in at the top level (see the interaction below).
      if (
        requireConsent.has(oidc.session!.uid) &&
        oidc.params?.prompt === "none"
      ) {
        return undefined;
      }
      return grantFor(ctx);
    },
    interactions: {
      policy,
      url: (_ctx, interaction) => `/interaction/${interaction.uid}`,
    },
    async renderError(ctx, out) {
      ctx.type = "html";
      ctx.body = `<!doctype html><title>Error</title><pre>${JSON.stringify(out)}</pre>`;
    },
  });

  /**
   * The tokens given to External agents, by the token: whose each is, and
   * when it expires, in seconds since the epoch.
   */
  const agentTokens = new Map<string, { sub: string; exp: number }>();

  // The gateway's on-behalf-of exchange, as Auth0 makes it (ADR 0101).
  if (externalAgents) {
    const { scope, swap } = externalAgents;
    provider.registerGrantType<Record<string, string | undefined>>(
      tokenExchange,
      async (ctx) => {
        const { client, params } = ctx.oidc;
        const from = agentTokens.get(params.subject_token ?? "");
        if (
          !from ||
          from.exp * 1000 <= Date.now() ||
          params.subject_token_type !== accessTokenType
        ) {
          throw new errors.InvalidGrant();
        }
        if (params.audience !== swap.audience) throw new errors.InvalidTarget();
        if (isBlocked(from.sub)) {
          ctx.status = 403;
          ctx.body = {
            error: "access_denied",
            error_description: "user is blocked",
          };
          return;
        }
        const token = new provider.AccessToken({
          accountId: from.sub,
          client,
          scope,
        } as ConstructorParameters<typeof provider.AccessToken>[0]);
        token.resourceServer = new provider.ResourceServer(swap.audience, {
          scope,
          audience: swap.audience,
          accessTokenTTL: accessTokenSeconds,
          accessTokenFormat: "jwt",
          jwt: { sign: { alg: "RS256" } },
        });
        ctx.body = {
          access_token: await token.save(),
          issued_token_type: accessTokenType,
          token_type: "Bearer",
          expires_in: accessTokenSeconds,
          scope,
        };
      },
      [
        "subject_token",
        "subject_token_type",
        "requested_token_type",
        "audience",
        "scope",
      ],
    );
  }

  // Auth0 gives every client the same `sid` for one session, in the ID
  // token. oidc-provider gives each client its own, and only to back-channel
  // clients.
  provider.Client.prototype.includeSid = () => true;
  provider.Session.prototype.sidFor = function sidFor(
    this: InstanceType<typeof provider.Session>,
    _clientId: string,
    value?: string,
  ) {
    if (value) return undefined;
    return this.uid;
  } as typeof provider.Session.prototype.sidFor;

  const records = tables();
  const tokens = lookupTokens();

  provider.use(async (ctx, next) => {
    // Auth0 answers at OAuth's well-known path too, where MCP clients look
    // first.
    if (ctx.path === "/.well-known/oauth-authorization-server") {
      ctx.path = "/.well-known/openid-configuration";
    }

    // The Impersonation lookup's token and its two reads, first, so a
    // suite's own fake Management API sees only its own client's calls.
    const found = await lookup(
      {
        url,
        client: options.lookupClient ?? lookupClient,
        users,
        isBlocked,
        tokens,
      },
      {
        method: ctx.method,
        path: ctx.path,
        query: new URLSearchParams(ctx.querystring),
        json: ctx.is("application/json") === "application/json",
        authorization: ctx.get("Authorization") || undefined,
        body: async () => JSON.parse((await readBody(ctx)) || "{}"),
      },
    );
    if (found) {
      ctx.status = found.status;
      ctx.type = "application/json";
      ctx.body = JSON.stringify(found.body);
      return;
    }

    if (answer && (await answer(ctx))) return;

    // The sign-out and Impersonation records.
    const target = ctx.get("X-Amz-Target");
    if (ctx.method === "POST" && ctx.path === "/" && target) {
      const answered = dynamo(records, target, await readBody(ctx));
      if (answered) {
        ctx.status = answered.status;
        ctx.type = "application/x-amz-json-1.0";
        ctx.body = JSON.stringify(answered.body);
        return;
      }
    }

    // Test-only: signs this browser context in as a User, without the form,
    // optionally with `requireConsent`. Each context has its own cookie, so
    // its own stub session.
    if (ctx.method === "POST" && ctx.path === "/__test/session") {
      const { user, requireConsent: consent } = JSON.parse(
        (await readBody(ctx)) || "{}",
      );
      if (!isUser(user)) {
        ctx.status = 400;
        ctx.body = { error: "unknown user" };
        return;
      }
      const session = new provider.Session();
      session.loginAccount({ accountId: user });
      await session.save(14 * 24 * 60 * 60);
      if (consent) requireConsent.add(session.uid);
      ctx.cookies.set(
        provider.cookieName("session"),
        session.jti,
        cookieOptions,
      );
      // The `sid` every client's ID token will carry.
      ctx.body = { sid: session.uid };
      return;
    }

    // The password-less "Sign in as…" form.
    const interaction = /^\/interaction\/([^/]+)(\/login)?$/.exec(ctx.path);
    if (interaction) {
      const details = await provider.interactionDetails(ctx.req, ctx.res);
      if (details.prompt.name === "blocked") {
        ctx.redirect(
          await provider.interactionResult(ctx.req, ctx.res, {
            error: "unauthorized",
            error_description: "user is blocked",
          }),
        );
        return;
      }
      if (details.prompt.name === "consent") {
        const grant = new provider.Grant({
          clientId: String(details.params.client_id),
          accountId: details.session!.accountId,
        });
        addScopes(grant, String(details.params.client_id));
        const grantId = await grant.save();
        ctx.redirect(
          await provider.interactionResult(
            ctx.req,
            ctx.res,
            { consent: { grantId } },
            { mergeWithLastSubmission: true },
          ),
        );
        return;
      }
      if (ctx.method === "POST" && interaction[2]) {
        const user = new URLSearchParams(await readBody(ctx)).get("user");
        ctx.status = 303;
        ctx.redirect(
          await provider.interactionResult(
            ctx.req,
            ctx.res,
            { login: { accountId: String(user) } },
            { mergeWithLastSubmission: false },
          ),
        );
        return;
      }
      const buttons = Object.entries(users)
        .map(
          ([id, user]) =>
            `<button type="submit" name="user" value="${id}">${escapeHtml(user.name)}</button>`,
        )
        .join("\n");
      ctx.type = "html";
      ctx.body = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Sign in</title></head>
<body>
<h1>Sign in as…</h1>
<form method="post" action="/interaction/${details.uid}/login">
${buttons}
</form>
</body>
</html>`;
      return;
    }

    await next();

    // A token for the gateway, which it may now swap.
    const given = (ctx.body as { access_token?: unknown } | undefined)
      ?.access_token;
    if (ctx.path === "/oauth/token" && typeof given === "string") {
      const claims = claimsOf(given);
      if (claims && claims.aud === externalAgents?.gateway) {
        agentTokens.set(given, claims);
      }
    }
  });

  provider.on("server_error", (_ctx, error) => console.error(error));

  return { provider, listener: provider.callback() };
}

/**
 * Serves `stub` on https at `port`, with the certificate the suite's servers
 * trust through `NODE_EXTRA_CA_CERTS` (`certificate.ts`).
 */
export function serveStub(
  stub: Stub,
  {
    port,
    keyFile,
    certificateFile,
  }: { port: number; keyFile: string; certificateFile: string },
): https.Server {
  const server = https.createServer(
    { key: readFileSync(keyFile), cert: readFileSync(certificateFile) },
    stub.listener,
  );
  server.listen(port, () =>
    console.log(`Stub sign-in provider on https://localhost:${port}`),
  );
  return server;
}
