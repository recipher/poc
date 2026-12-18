import { StatelessStateStore } from "@auth0/auth0-server-js";
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";

import {
  type AuthOptions,
  createAuthClient,
  handleAuth,
  requireSignIn,
} from "./auth";
import { type CookieJar, cookieHandler } from "./cookies";
import { type FakeUser, fakeAuth0 } from "./fake-auth0";
import type { ImpersonationRecord } from "./impersonation";
import type { SignOutRecord } from "./sign-out-record";

const shellUrl = "https://shell.example";
const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };
const cookieSecret = "a-cookie-secret-that-is-long-enough-to-use";

/**
 * The Shell, Worker and Account on `qa`, sharing Auth0, the sign-out record
 * and the signing key pair: its private half the Shell's alone, its public
 * half each App's.
 */
async function setUp({
  shell: shellOptions = {},
  worker: workerOptions = {},
}: { shell?: Partial<AuthOptions>; worker?: Partial<AuthOptions> } = {}) {
  const auth0 = await fakeAuth0("auth.example");
  const { privateKey, publicKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  const ended = new Set<string>();
  const record: SignOutRecord = {
    hasEnded: async (sid) => ended.has(sid),
    end: async (sid) => void ended.add(sid),
  };
  const shared = {
    auth0: { domain: "auth.example", shellClientId: "shell-client" },
    signOutRecord: { name: "sign-out-record" },
    record,
    stage: "qa",
    customFetch: auth0.customFetch,
  };
  const shellSettings: AuthOptions = {
    ...shared,
    name: "shell",
    role: { kind: "shell" },
    url: shellUrl,
    client: {
      clientId: "shell-client",
      clientSecret: "shell-secret",
      cookieSecret,
    },
    credentialSigner: { privateKey: await exportPKCS8(privateKey) },
    ...shellOptions,
  };
  const app = (name: string, options: Partial<AuthOptions> = {}) =>
    createAuthClient({
      ...shared,
      name,
      role: { kind: "app", shellUrl },
      url: `https://${name}.example`,
      client: {
        clientId: `${name}-client`,
        clientSecret: `${name}-secret`,
        cookieSecret,
      },
      ...options,
    })!;
  const credential = {
    publicKeys: JSON.stringify([await exportSPKI(publicKey)]),
  };
  const shell = createAuthClient(shellSettings)!;

  /** Signs in to the Shell as `user`, returning the Session's cookies. */
  async function signIn(user: FakeUser = alice, sid = "sid-1") {
    const login = await handleAuth(
      shell,
      new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    );
    const callback = await handleAuth(
      shell,
      new Request(auth0.authorize(login.headers.get("Location")!, user, sid), {
        headers: { Cookie: pairs(login).join("; ") },
      }),
    );
    return pairs(callback).filter((pair) =>
      pair.startsWith("poc_shell_session"),
    );
  }

  /** The Shell's page request with `cookie`, signed in. */
  async function signedIn(cookie: string) {
    const result = await requireSignIn(
      shell,
      new Request(`${shellUrl}/worker`, { headers: { Cookie: cookie } }),
      { reloadDocument: () => new Response(null, { status: 401 }) },
    );
    if (result.kind !== "signed-in") throw new Error("not signed in");
    return result;
  }

  return {
    signIn,
    signedIn,
    ended,
    worker: app("worker", { credential, ...workerOptions }),
    account: app("account", { credential }),
  };
}

/** The `name=value` pairs a response sets. */
function pairs(response: Response) {
  return response.headers.getSetCookie().map((header) => header.split(";")[0]);
}

describe("the Shell proves the User to an App", () => {
  it("with a credential the App turns into the Session's User and sid", async () => {
    const { signIn, signedIn, worker } = await setUp();
    const session = await signedIn((await signIn()).join("; "));

    const issued = await session.credentialFor("worker");

    if (issued.kind !== "credential") throw new Error(issued.reason);
    expect(await worker.checkCredential(issued.credential)).toEqual({
      kind: "user",
      sid: session.sid,
      user: session.user,
    });
    expect(session.sid).toBe("sid-1");
    expect(session.user).toEqual({
      id: "auth0|alice",
      name: "Alice",
      email: "alice@example.com",
    });
  });

  it("only to the App it's addressed to", async () => {
    const { signIn, signedIn, account } = await setUp();
    const session = await signedIn((await signIn()).join("; "));

    const issued = await session.credentialFor("worker");

    if (issued.kind !== "credential") throw new Error(issued.reason);
    expect(await account.checkCredential(issued.credential)).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("only on the stage it's addressed to", async () => {
    const { signIn, signedIn, worker } = await setUp({
      shell: { stage: "johnny" },
    });
    const session = await signedIn((await signIn()).join("; "));

    const issued = await session.credentialFor("worker");

    if (issued.kind !== "credential") throw new Error(issued.reason);
    expect(await worker.checkCredential(issued.credential)).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("until the Session is signed out", async () => {
    const { signIn, signedIn, worker, ended } = await setUp();
    const session = await signedIn((await signIn()).join("; "));
    const issued = await session.credentialFor("worker");
    if (issued.kind !== "credential") throw new Error(issued.reason);

    ended.add("sid-1");

    expect(await worker.checkCredential(issued.credential)).toEqual({
      kind: "refused",
      reason: "signed-out",
    });
  });

  it("as the Impersonated User during an Impersonation, with the Impersonator", async () => {
    const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
    const impersonations: ImpersonationRecord = {
      read: async (sid) => (sid === "sid-1" ? bob : undefined),
      start: async () => {},
      end: async () => {},
    };
    const impersonation = {
      impersonatable: ["bob@example.com"],
      impersonations,
      userLookup: { byEmail: async () => [] },
    };
    const { signIn, signedIn, worker } = await setUp({
      shell: impersonation,
      worker: impersonation,
    });
    const session = await signedIn((await signIn()).join("; "));

    const issued = await session.credentialFor("worker");

    if (issued.kind !== "credential") throw new Error(issued.reason);
    expect(await worker.checkCredential(issued.credential)).toEqual({
      kind: "user",
      sid: "sid-1",
      user: bob,
      impersonator: {
        id: "auth0|alice",
        name: "Alice",
        email: "alice@example.com",
      },
    });
  });
});

describe("an App refuses every credential", () => {
  it.each([
    ["the public key", { credential: undefined }],
    ["a public key it can read", { credential: { publicKeys: "" } }],
    ["the stage", { stage: undefined }],
  ])("without %s", async (_, without) => {
    const { signIn, signedIn, worker } = await setUp({ worker: without });
    const session = await signedIn((await signIn()).join("; "));
    const issued = await session.credentialFor("worker");
    if (issued.kind !== "credential") throw new Error(issued.reason);

    expect(await worker.checkCredential(issued.credential)).toEqual({
      kind: "refused",
      reason: "not-configured",
    });
  });
});

describe("the Shell has no credential", () => {
  it("for a Session with no ID token, one open before the Shell kept them, and says so", async () => {
    const { signedIn } = await setUp();
    const jar: CookieJar = { cookies: {}, setCookies: [] };
    await new StatelessStateStore<CookieJar>(
      { secret: cookieSecret, rolling: false, absoluteDuration: 3600 },
      cookieHandler,
    ).set(
      "poc_shell_session",
      {
        user: { ...alice, sid: "sid-1" },
        idToken: undefined,
        refreshToken: undefined,
        tokenSets: [],
        internal: { sid: "sid-1", createdAt: Math.floor(Date.now() / 1000) },
      },
      false,
      jar,
    );
    const session = await signedIn(
      jar.setCookies.map((header) => header.split(";")[0]).join("; "),
    );

    expect(await session.credentialFor("worker")).toEqual({
      kind: "unavailable",
      reason: "no-id-token",
    });
  });

  it.each([
    ["its signing key", { credentialSigner: undefined }],
    ["its stage", { stage: undefined }],
  ])("without %s", async (_, without) => {
    const { signIn, signedIn } = await setUp({ shell: without });
    const session = await signedIn((await signIn()).join("; "));

    expect(await session.credentialFor("worker")).toEqual({
      kind: "unavailable",
      reason: "not-configured",
    });
  });
});

describe("the Shell's Session cookie, with its ID token", () => {
  /**
   * A User whose ID token is the size of a real one: the claims of Auth0's
   * for `openid profile email` on a database connection, with a long name
   * and email, and the claims a tenant's Actions add (the real token's own
   * aren't kept here), which bring the cookie to what the real one measured.
   */
  const realistic: FakeUser = {
    sub: "auth0|6659c1f04be2d3a7c9e0b1a2",
    name: "Bartholomew Featherstonehaugh-Cholmondeley",
    email:
      "bartholomew.featherstonehaugh-cholmondeley@brightside-homes.example",
    claims: {
      nickname: "bartholomew.featherstonehaugh-cholmondeley",
      picture:
        "https://s.gravatar.com/avatar/5658ffccee7f0ebfda2b226238b1eb6e?s=480&r=pg&d=https%3A%2F%2Fcdn.auth0.com%2Favatars%2Fbf.png",
      updated_at: "2026-12-18T12:00:00.000Z",
      email_verified: true,
      given_name: "Bartholomew",
      family_name: "Featherstonehaugh-Cholmondeley",
      locale: "en-GB",
      // Stands in for what more the real token holds, which isn't kept
      // here: sized so the cookie comes to what the real one measured.
      "https://poc.example/more": "x".repeat(840),
    },
  };

  /**
   * The most bytes the Session cookie may take of a request's headers, all
   * its chunks with their names: 6 KB of the 10 KB the CDN lets through,
   * which leaves 4 KB for the request's other cookies and headers. The
   * real one measured 3,841, so it has some 2 KB to grow before this
   * fails, which is well before a request would.
   */
  const sessionCookieBudget = 6 * 1024;

  /** What the real Shell Session cookie measured on a personal stage, in bytes. */
  const measured = 3_841;

  it("stays inside its budget of the 10 KB of request headers the CDN lets through, for an ID token the size of a real one", async () => {
    const { signIn } = await setUp();

    const session = await signIn(realistic, "k9Xw2pLr7QmZt4VbN8sYc1HdJ6fGa3Ue");

    // As a browser sends it back: each chunk as `name=value`, "; " between.
    const bytes = Buffer.byteLength(session.join("; "));
    // The token here is no smaller than the real one, which took two of
    // the library's 3,072-character chunks (3,091 + 750 with their names).
    expect(session.length).toBeGreaterThanOrEqual(2);
    expect(bytes).toBeGreaterThanOrEqual(measured);
    expect(bytes).toBeLessThan(sessionCookieBudget);
  });

  it("holds the ID token once, and no access token", async () => {
    const { signIn } = await setUp();

    const session = await signIn();

    const state = await new StatelessStateStore<CookieJar>(
      { secret: cookieSecret, rolling: false, absoluteDuration: 3600 },
      cookieHandler,
    ).get("poc_shell_session", {
      cookies: Object.fromEntries(
        session.map((pair) => pair.split("=") as [string, string]),
      ),
      setCookies: [],
    });
    expect(state).toEqual({
      user: { ...alice, sid: "sid-1" },
      idToken: expect.stringMatching(/^[\w-]+\.[\w-]+\.[\w-]+$/),
      tokenSets: [],
      internal: { sid: "sid-1", createdAt: expect.any(Number) },
      exp: expect.any(Number),
    });
  });
});
