// The e2e suite's stand-in for Auth0: `oidc-provider`, set up to behave like
// Auth0 for the packages' `auth0-server-js`, on https with the suite's
// self-signed certificate. It fakes DynamoDB's sign-out record, Auth0's
// Management API, EventBridge (`events.ts`) and Realtime (`nudges.ts`) too.
// Nothing test-only reaches the packages: tests drive it only through the
// browser and `/__test/*`.

import { readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import https from "node:https";

import Provider, {
  interactionPolicy,
  type KoaContextWithOIDC,
} from "oidc-provider";

import {
  certificateFile,
  clients,
  isolatedAccessUrl,
  isolatedInboxUrl,
  isolatedServiceUrl,
  isolatedWorkerUrl,
  keyFile,
  type Package,
  packages,
  rolesClaim,
  stubPort,
  stubUrl,
  urls,
  users,
} from "./config.ts";
import { putEvents } from "./events.ts";
import { attachBroker, topics } from "./nudges.ts";
import { isBlocked, management } from "./management.ts";

type UserId = keyof typeof users;

function isUser(id: unknown): id is UserId {
  return typeof id === "string" && Object.hasOwn(users, id);
}

// Its cookies go with framed requests too: the packages are on http and the
// stub on https, which Chromium counts as cross-site.
const cookieOptions = {
  httpOnly: true,
  sameSite: "none",
  secure: true,
} as const;

const scope = "openid profile email";

/**
 * Stub sessions (by `uid`) whose clients each need consent before they can
 * sign in silently, as Auth0's per-client consent does: set by a test with
 * `requireConsent`.
 */
const requireConsent = new Set<string>();

/** Auth0 asks for no consent: every client gets a grant for its scopes. */
async function grantFor(ctx: KoaContextWithOIDC) {
  const { oidc } = ctx;
  const grant = new oidc.provider.Grant({
    clientId: oidc.client!.clientId,
    accountId: oidc.session!.accountId,
  });
  grant.addOIDCScope(scope);
  await grant.save();
  return grant;
}

/** The Apps the suite also runs in Isolation, at their Isolated URLs. */
const isolatedUrls: Partial<Record<Package, string>> = {
  worker: isolatedWorkerUrl,
  access: isolatedAccessUrl,
  service: isolatedServiceUrl,
  inbox: isolatedInboxUrl,
};

/**
 * The URLs that sign in as a package's client: its own, and for the Apps
 * the suite runs in Isolation, their Isolated servers' too.
 */
function signInUrls(name: Package) {
  const isolated = isolatedUrls[name];
  return isolated ? [urls[name], isolated] : [urls[name]];
}

/**
 * Where a client may sign out back to: the Shell to its own `/` (ADR 0005),
 * and the Apps the suite runs in Isolation to their Isolated servers' (ADR
 * 0006).
 */
function signOutUrls(name: Package) {
  if (name === "shell") return [`${urls.shell}/`];
  const isolated = isolatedUrls[name];
  return isolated ? [`${isolated}/`] : [];
}

/**
 * oidc-provider's prompts, and first a refusal for a User an Administrator
 * blocked through the fake Management API: Auth0 checks at every sign-in,
 * silent or not, and sends the client back with `unauthorized`. A silent
 * one fails with it here; otherwise the interaction below ends with it.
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

const provider = new Provider(`${stubUrl}/`, {
  clients: packages.map((name) => ({
    client_id: clients[name].clientId,
    client_secret: clients[name].clientSecret,
    redirect_uris: signInUrls(name).map((url) => `${url}/auth/callback`),
    post_logout_redirect_uris: signOutUrls(name),
    grant_types: ["authorization_code"],
    response_types: ["code"],
    token_endpoint_auth_method: "client_secret_post",
  })),
  // Auth0's paths.
  routes: {
    authorization: "/authorize",
    token: "/oauth/token",
    jwks: "/.well-known/jwks.json",
    end_session: "/oidc/logout",
    userinfo: "/userinfo",
  },
  scopes: ["openid", "profile", "email"],
  claims: {
    // Every package asks for `openid`, so every ID token gets the roles, as
    // Auth0's post-login Action gives them to every client.
    openid: ["sub", rolesClaim],
    profile: ["name"],
    email: ["email", "email_verified"],
  },
  // Name and email in the ID token, as Auth0 puts them.
  conformIdTokenClaims: false,
  cookies: { long: cookieOptions, short: cookieOptions },
  features: {
    devInteractions: { enabled: false },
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
          [rolesClaim]: user.roles,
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

// Auth0 gives every client the same `sid` for one session, in the ID token.
// oidc-provider gives each client its own, and only to back-channel clients.
provider.Client.prototype.includeSid = () => true;
provider.Session.prototype.sidFor = function sidFor(
  this: InstanceType<typeof provider.Session>,
  _clientId: string,
  value?: string,
) {
  if (value) return undefined;
  return this.uid;
} as typeof provider.Session.prototype.sidFor;

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
}

/**
 * The sign-out record's DynamoDB table, by `sid`: in memory for the run,
 * ignoring the TTL. The packages reach it at `AWS_ENDPOINT_URL_DYNAMODB`.
 */
const signOutRecord = new Map<string, unknown>();

/** Answers DynamoDB's `GetItem` and `PutItem`, as JSON over HTTP. */
async function dynamo(target: string, body: string) {
  const request = JSON.parse(body || "{}");
  switch (target) {
    case "DynamoDB_20120810.GetItem": {
      const item = signOutRecord.get(request.Key?.sid?.S);
      return { status: 200, body: item ? { Item: item } : {} };
    }
    case "DynamoDB_20120810.PutItem":
      signOutRecord.set(request.Item?.sid?.S, request.Item);
      return { status: 200, body: {} };
  }
  return {
    status: 400,
    body: {
      __type: "com.amazonaws.dynamodb.v20120810#UnknownOperationException",
      message: `The stub doesn't answer ${target}`,
    },
  };
}

provider.use(async (ctx, next) => {
  // Access's calls to the Management API, and its token for them.
  const answer = await management({
    method: ctx.method,
    path: ctx.path,
    query: new URLSearchParams(ctx.querystring),
    json: ctx.is("application/json") === "application/json",
    authorization: ctx.get("Authorization") || undefined,
    body: async () => JSON.parse((await readBody(ctx.req)) || "{}"),
  });
  if (answer) {
    ctx.status = answer.status;
    ctx.type = "application/json";
    ctx.body = JSON.stringify(answer.body);
    return;
  }

  const target = ctx.get("X-Amz-Target");
  // The Apps' Events, at `AWS_ENDPOINT_URL_EVENTBRIDGE`: answered first,
  // then delivered.
  if (ctx.method === "POST" && target === "AWSEvents.PutEvents") {
    const { status, body, deliver } = putEvents(await readBody(ctx.req));
    ctx.status = status;
    ctx.type = "application/x-amz-json-1.1";
    ctx.body = JSON.stringify(body);
    ctx.res.once("finish", deliver);
    return;
  }

  // The Apps' Nudges, IoT's data-plane publish at the `Realtime` link's
  // endpoint, out to the broker's subscribers.
  const published = await topics(ctx.method, ctx.path, async () =>
    Buffer.from(await readBody(ctx.req)),
  );
  if (published) {
    ctx.status = published.status;
    ctx.type = "application/json";
    ctx.body = JSON.stringify(published.body);
    return;
  }

  if (ctx.method === "POST" && ctx.path === "/" && target) {
    const { status, body } = await dynamo(target, await readBody(ctx.req));
    ctx.status = status;
    ctx.type = "application/x-amz-json-1.0";
    ctx.body = JSON.stringify(body);
    return;
  }

  // Test-only: signs this browser context in as a User, without the form,
  // optionally with `requireConsent`. Each context has its own cookie, so
  // its own stub session.
  if (ctx.method === "POST" && ctx.path === "/__test/session") {
    const { user, requireConsent: consent } = JSON.parse(
      (await readBody(ctx.req)) || "{}",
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
    ctx.cookies.set(provider.cookieName("session"), session.jti, cookieOptions);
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
      grant.addOIDCScope(scope);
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
      const user = new URLSearchParams(await readBody(ctx.req)).get("user");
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
});

provider.on("server_error", (_ctx, error) => console.error(error));

const server = https.createServer(
  { key: readFileSync(keyFile), cert: readFileSync(certificateFile) },
  provider.callback(),
);
// Browsers connect to the broker here, as to IoT.
attachBroker(server);
server.listen(stubPort, () =>
  console.log(`Stub sign-in provider on ${stubUrl}`),
);
