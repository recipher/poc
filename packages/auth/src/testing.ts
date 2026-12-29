/**
 * `@poc/auth/testing`: the MCP gateway and its Auth0 (ADR 0101) for each
 * App's route test of its tool endpoints, signing real credentials for the
 * App's own check. Vendored, so an External App's test has it too.
 */
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";

import { fakeAuth0 } from "./core/fake-auth0";
import { signGatewayCredential } from "./core/gateway-credential";

/** The User the gateway's credentials name, unless told otherwise. */
const alice = { sub: "auth0|alice", email: "alice@example.com" };

const stage = "test";
const domain = "auth.example";

/** The platform's links an App's sign-in reads, for the stand-in Auth0. */
export const standInLinks = {
  Auth0: { domain, shellClientId: "shell-client" },
  SignOutRecord: { name: "no-such-table" },
};

/** The App `slug`'s own `<App>Auth` link, for the stand-in Auth0. */
export const standInClient = (slug: string) => ({
  clientId: `${slug}-client`,
  clientSecret: `${slug}-secret`,
  cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
});

const audience = "https://tools.example";
const clientId = "gateway-client";

/** What a test may have wrong, or its own, about a credential. */
export type GatewayCredentialOptions = {
  /** The App it's addressed to. */
  app?: string;
  /** The stage it's addressed to. */
  stage?: string;
  /** How long ago the gateway signed it, in seconds. */
  signedSecondsAgo?: number;
  /** Signs it with a key that isn't the gateway's. */
  anotherKey?: boolean;
  /** The token's User: with no `email`, a token without one. */
  user?: { sub: string; email?: string };
  /** The API the token is meant for. */
  audience?: string;
  /** The client the token was issued to. */
  clientId?: string;
  /** How long ago Auth0 issued the token, good for 600 seconds. */
  issuedSecondsAgo?: number;
};

/** Every credential of the gateway's an App must refuse, by what's wrong. */
export const badGatewayCredentials: [string, GatewayCredentialOptions][] = [
  ["addressed to another App", { app: "another" }],
  ["addressed to another stage", { stage: "another" }],
  ["signed by another key", { anotherKey: true }],
  ["signed over a minute ago", { signedSecondsAgo: 70 }],
  ["whose token is for another API", { audience: "https://other.example" }],
  ["whose token is another client's", { clientId: "another-client" }],
  ["whose token has expired", { issuedSecondsAgo: 610 }],
  ["whose token has no email", { user: { sub: alice.sub } }],
];

const secondsAgo = (seconds = 0) => new Date(Date.now() - seconds * 1000);

async function keyPair() {
  const { privateKey, publicKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  return {
    privateKey: await exportPKCS8(privateKey),
    publicKey: await exportSPKI(publicKey),
  };
}

/**
 * The gateway, calling the App `slug`. For the App's `Resource`, `links` are
 * those its check reads, and `client` its own `<App>Auth`. Its sign-out
 * record's table doesn't exist, so a check that read it would refuse. The
 * App's `fetch` must be `fetch`, which answers as Auth0.
 */
export async function gatewayStandIn(slug: string) {
  const [auth0, key, another] = await Promise.all([
    fakeAuth0(domain),
    keyPair(),
    keyPair(),
  ]);
  return {
    links: {
      App: { name: slug, stage },
      ...standInLinks,
      GatewayCredential: {
        publicKeys: JSON.stringify([key.publicKey]),
        audience,
        clientId,
      },
    },
    client: standInClient(slug),
    fetch: auth0.customFetch,
    /** A credential the gateway signs for a call to the App: a good one, but for `options`. */
    async credential(options: GatewayCredentialOptions = {}) {
      return signGatewayCredential({
        privateKey: (options.anotherKey ? another : key).privateKey,
        app: options.app ?? slug,
        stage: options.stage ?? stage,
        now: secondsAgo(options.signedSecondsAgo),
        accessToken: await auth0.accessToken(options.user ?? alice, {
          audience: options.audience ?? audience,
          clientId: options.clientId ?? clientId,
          issuedAt: secondsAgo(options.issuedSecondsAgo),
        }),
      });
    },
  };
}
