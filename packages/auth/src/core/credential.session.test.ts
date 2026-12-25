import { StatelessStateStore } from "@auth0/auth0-server-js";
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";

import {
  type AuthOptions,
  createAuthClient,
  credentialOptions,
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

/** A signing key pair, as the deploy makes one: PEMs. */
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
 * The Shell, Home, Worker, Account and Time on `qa`, sharing Auth0, the
 * sign-out record and two signing key pairs, the Shell's and Home's: each
 * private half its signer's alone, and the public halves the Apps'.
 */
async function setUp({
  shell: shellOptions = {},
  home: homeOptions = {},
  worker: workerOptions = {},
  time: timeOptions = {},
}: Partial<
  Record<"shell" | "home" | "worker" | "time", Partial<AuthOptions>>
> = {}) {
  const auth0 = await fakeAuth0("auth.example");
  const shellKey = await keyPair();
  const homeKey = await keyPair();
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
    credentialSigner: { privateKey: shellKey.privateKey },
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
  const credential = { publicKeys: JSON.stringify([shellKey.publicKey]) };
  const homeCredential = {
    publicKeys: JSON.stringify([homeKey.publicKey]),
    clientId: "home-client",
  };
  const signers = {
    shell: createAuthClient(shellSettings)!,
    home: app("home", {
      homeCredentialSigner: { privateKey: homeKey.privateKey },
      ...homeOptions,
    }),
  };

  /** Signs in to the Shell, or Home, as `user`, returning the Session's cookies. */
  async function signIn(
    user: FakeUser = alice,
    sid = "sid-1",
    to: keyof typeof signers = "shell",
  ) {
    const login = await handleAuth(
      signers[to],
      new Request(`https://${to}.example/auth/login?returnTo=%2F`),
    );
    const callback = await handleAuth(
      signers[to],
      new Request(auth0.authorize(login.headers.get("Location")!, user, sid), {
        headers: { Cookie: pairs(login).join("; ") },
      }),
    );
    return pairs(callback).filter((pair) =>
      pair.startsWith(`poc_${to}_session`),
    );
  }

  /** The Shell's page request, or Home's, with `cookie`, signed in. */
  async function signedIn(cookie: string, to: keyof typeof signers = "shell") {
    const result = await requireSignIn(
      signers[to],
      new Request(`https://${to}.example/worker`, {
        headers: { Cookie: cookie },
      }),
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
    time: app("time", { credential, homeCredential, ...timeOptions }),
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

describe("Home proves the User to an App", () => {
  /** A credential Home signs for Time, in a Session of Alice's. */
  async function fromHome({
    signIn,
    signedIn,
  }: Awaited<ReturnType<typeof setUp>>) {
    const cookies = await signIn(alice, "sid-1", "home");
    const session = await signedIn(cookies.join("; "), "home");
    const issued = await session.credentialFor("time");
    if (issued.kind !== "credential") throw new Error(issued.reason);
    return issued.credential;
  }

  it.each([
    ["framed by the Shell", { kind: "app", shellUrl }],
    ["in Isolation", { kind: "isolated-app" }],
  ] as const)(
    "%s, with a credential the App turns into the Session's User and sid",
    async (_, role) => {
      const suite = await setUp({ home: { role } });

      expect(
        await suite.time.checkHomeCredential(await fromHome(suite)),
      ).toEqual({
        kind: "user",
        sid: "sid-1",
        user: { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
      });
    },
  );

  it("only where the App asks for Home's, never at its tool endpoints", async () => {
    const suite = await setUp();

    expect(await suite.time.checkCredential(await fromHome(suite))).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("where the Shell's own credential isn't taken", async () => {
    const { signIn, signedIn, time } = await setUp();
    const session = await signedIn((await signIn()).join("; "));
    const issued = await session.credentialFor("time");
    if (issued.kind !== "credential") throw new Error(issued.reason);

    expect(await time.checkHomeCredential(issued.credential)).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("until the Session is signed out", async () => {
    const suite = await setUp();
    const credential = await fromHome(suite);

    suite.ended.add("sid-1");

    expect(await suite.time.checkHomeCredential(credential)).toEqual({
      kind: "refused",
      reason: "signed-out",
    });
  });

  it("as the Impersonated User during an Impersonation, with the Impersonator", async () => {
    const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
    const impersonation = {
      impersonatable: ["bob@example.com"],
      impersonations: {
        read: async (sid: string) => (sid === "sid-1" ? bob : undefined),
        start: async () => {},
        end: async () => {},
      },
      userLookup: { byEmail: async () => [] },
    };
    const suite = await setUp({ home: impersonation, time: impersonation });

    expect(
      await suite.time.checkHomeCredential(await fromHome(suite)),
    ).toMatchObject({ user: bob, impersonator: { id: "auth0|alice" } });
  });

  it.each([
    ["Home's public keys", { homeCredential: undefined }],
    ["the stage", { stage: undefined }],
  ])("to none without %s", async (_, without) => {
    const suite = await setUp({ time: without });

    expect(await suite.time.checkHomeCredential(await fromHome(suite))).toEqual(
      { kind: "refused", reason: "not-configured" },
    );
  });
});

describe("a package's credential options", () => {
  it("are its links, each absent when it isn't linked", () => {
    const signer = { privateKey: "a-key" };
    const homeCredential = { publicKeys: "[]", clientId: "home-client" };

    expect(
      credentialOptions({ App: { stage: "qa" }, HomeCredentialSigner: signer }),
    ).toEqual({ stage: "qa", homeCredentialSigner: signer });
    expect(credentialOptions({ HomeCredential: homeCredential })).toEqual({
      homeCredential,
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

describe.each(["shell", "home"] as const)(
  "the Session cookie, with its ID token, of the %s",
  (signer) => {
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

      const session = await signIn(
        realistic,
        "k9Xw2pLr7QmZt4VbN8sYc1HdJ6fGa3Ue",
        signer,
      );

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

      const session = await signIn(alice, "sid-1", signer);

      const state = await new StatelessStateStore<CookieJar>(
        { secret: cookieSecret, rolling: false, absoluteDuration: 3600 },
        cookieHandler,
      ).get(`poc_${signer}_session`, {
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
  },
);

describe("the Session cookie of an App that signs no credential", () => {
  it("holds no ID token", async () => {
    const { signIn } = await setUp({
      home: { homeCredentialSigner: undefined },
    });

    const session = await signIn(alice, "sid-1", "home");

    const state = await new StatelessStateStore<CookieJar>(
      { secret: cookieSecret, rolling: false, absoluteDuration: 3600 },
      cookieHandler,
    ).get("poc_home_session", {
      cookies: Object.fromEntries(
        session.map((pair) => pair.split("=") as [string, string]),
      ),
      setCookies: [],
    });
    expect(state?.user?.sub).toBe("auth0|alice");
    expect(state?.idToken).toBeUndefined();
  });
});
