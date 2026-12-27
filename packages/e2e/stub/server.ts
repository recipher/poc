// The e2e suite's stand-in for Auth0, built on `@poc/stub` (ADR 0029),
// which fakes sign-in, the sign-out record and the Impersonation lookup.
// This adds the platform's own: Auth0's Management API for Access
// (`management.ts`), its Authentication API's Change Password email for
// Settings (`authentication.ts`), EventBridge (`events.ts`) and Realtime
// (`nudges.ts`).
// Nothing test-only reaches the packages: tests drive it only through the
// browser and `/__test/*`.

import { emailClaim } from "@poc/auth/core/email-claim";
import { readScope } from "@poc/gateway/contract";
import { createStub, readBody, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  clients,
  externalAgent,
  gatewayAuth,
  gatewayUrl,
  isolatedAccessUrl,
  isolatedInboxUrl,
  isolatedServiceUrl,
  isolatedSettingsUrl,
  isolatedWorkerUrl,
  keyFile,
  maintenanceUrls,
  type Package,
  packages,
  stubPort,
  stubUrl,
  urls,
} from "./config.ts";
import { authentication } from "./authentication.ts";
import { putEvents } from "./events.ts";
import { attachBroker, topics } from "./nudges.ts";
import { isBlocked, management, signInUsers } from "./management.ts";

/**
 * The Apps the suite also runs in Isolation, at their Isolated URLs:
 * Account's only for Planned Maintenance (ADR 0054).
 */
const isolatedUrls: Partial<Record<Package, string>> = {
  worker: isolatedWorkerUrl,
  account: maintenanceUrls.isolatedAccount,
  access: isolatedAccessUrl,
  service: isolatedServiceUrl,
  inbox: isolatedInboxUrl,
  settings: isolatedSettingsUrl,
};

/**
 * The URLs that sign in as a package's client: its own, for the Apps the
 * suite runs in Isolation, their Isolated servers' too, and for Account and
 * Home, the ones the Shell for Maintenance frames.
 */
function signInUrls(name: Package) {
  const isolated = isolatedUrls[name];
  return [
    urls[name],
    ...(isolated ? [isolated] : []),
    ...(name === "account" || name === "home" ? [maintenanceUrls[name]] : []),
  ];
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

const stub = createStub({
  url: stubUrl,
  clients: packages.map((name) => ({
    clientId: clients[name].clientId,
    clientSecret: clients[name].clientSecret,
    redirectUris: signInUrls(name).map((url) => `${url}/auth/callback`),
    postLogoutRedirectUris: signOutUrls(name),
  })),
  // With any email Settings has changed since (an Email change).
  users: signInUsers,
  // An Administrator blocks a User through the fake Management API.
  isBlocked,
  externalAgents: {
    gateway: gatewayUrl,
    scope: readScope,
    emailClaim,
    clients: [externalAgent],
    swap: gatewayAuth,
  },
  async answer(ctx) {
    // Access's calls to the Management API, and its token for them.
    const answer = await management({
      method: ctx.method,
      path: ctx.path,
      query: new URLSearchParams(ctx.querystring),
      json: ctx.is("application/json") === "application/json",
      authorization: ctx.get("Authorization") || undefined,
      body: async () => JSON.parse((await readBody(ctx)) || "{}"),
    });
    if (answer) {
      ctx.status = answer.status;
      ctx.type = "application/json";
      ctx.body = JSON.stringify(answer.body);
      return true;
    }

    // Settings' password link, through the Authentication API.
    const authenticated = await authentication({
      method: ctx.method,
      path: ctx.path,
      body: async () => JSON.parse((await readBody(ctx)) || "{}"),
    });
    if (authenticated) {
      ctx.status = authenticated.status;
      ctx.type = authenticated.type;
      ctx.body = authenticated.body;
      return true;
    }

    // The Apps' Events, at `AWS_ENDPOINT_URL_EVENTBRIDGE`: answered first,
    // then delivered.
    if (
      ctx.method === "POST" &&
      ctx.get("X-Amz-Target") === "AWSEvents.PutEvents"
    ) {
      const { status, body, deliver } = putEvents(await readBody(ctx));
      ctx.status = status;
      ctx.type = "application/x-amz-json-1.1";
      ctx.body = JSON.stringify(body);
      ctx.res.once("finish", deliver);
      return true;
    }

    // The Apps' Nudges, IoT's data-plane publish at the `Realtime` link's
    // endpoint, out to the broker's subscribers.
    const published = await topics(ctx.method, ctx.path, async () =>
      Buffer.from(await readBody(ctx)),
    );
    if (published) {
      ctx.status = published.status;
      ctx.type = "application/json";
      ctx.body = JSON.stringify(published.body);
      return true;
    }

    return false;
  },
});

const server = serveStub(stub, { port: stubPort, keyFile, certificateFile });
// Browsers connect to the broker here, as to IoT.
attachBroker(server);
