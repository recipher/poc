import {
  decodeJwt,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
  importPKCS8,
  SignJWT,
} from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { credentialCheck, parsePublicKeys, signCredential } from "./credential";
import { fakeAuth0 } from "./fake-auth0";
import type { ImpersonationRecord } from "./impersonation";
import type { SignOutRecord } from "./sign-out-record";

const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };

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

/** A sign-out record in memory, standing in for the DynamoDB table. */
function inMemoryRecord(): SignOutRecord & { ended: Set<string> } {
  const ended = new Set<string>();
  return {
    ended,
    hasEnded: async (sid) => ended.has(sid),
    end: async (sid) => void ended.add(sid),
  };
}

const auth0Link = { domain: "auth.example", shellClientId: "shell-client" };

/** Midday: the moment each test's check is made, unless it says. */
const noon = new Date("2026-12-18T12:00:00Z");

function secondsBefore(date: Date, seconds: number) {
  return new Date(date.getTime() - seconds * 1000);
}

/**
 * The Shell's signing key, Auth0, and Worker's check on `qa`, made at
 * `noon`. `credential` is one the Shell signs for Alice's Session `sid-1`,
 * which began a minute before, unless told otherwise.
 */
async function setUp(
  options: Partial<Parameters<typeof credentialCheck>[0]> = {},
) {
  const auth0 = await fakeAuth0("auth.example");
  const key = await keyPair();
  const record = inMemoryRecord();
  const check = credentialCheck({
    app: "worker",
    stage: "qa",
    publicKeys: [key.publicKey],
    auth0: auth0Link,
    record,
    customFetch: auth0.customFetch,
    now: () => noon,
    ...options,
  });

  async function credential({
    privateKey = key.privateKey,
    stage = "qa",
    app = "worker",
    signedAt = noon,
    idToken,
  }: {
    privateKey?: string;
    stage?: string;
    app?: string;
    signedAt?: Date;
    idToken?: string;
  } = {}) {
    return signCredential({
      privateKey,
      stage,
      app,
      now: signedAt,
      idToken:
        idToken ??
        (await auth0.idToken("shell-client", alice, "sid-1", {
          issuedAt: secondsBefore(noon, 60),
        })),
    });
  }

  return { auth0, key, record, check, credential };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the credential the Shell signs", () => {
  it("gives the App the User and sid of the Shell's ID token", async () => {
    const { check, credential } = await setUp();

    expect(await check(await credential())).toEqual({
      kind: "user",
      sid: "sid-1",
      user: { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
    });
  });

  it("expires a minute after it's signed", async () => {
    const { credential } = await setUp();

    const { iat, exp } = decodeJwt(await credential());

    expect(iat).toBe(noon.getTime() / 1000);
    expect(exp).toBe(noon.getTime() / 1000 + 60);
  });

  it("makes no claim of its own about the User", async () => {
    const { credential } = await setUp();

    const claims = decodeJwt(await credential());

    expect(Object.keys(claims).sort()).toEqual([
      "aud",
      "exp",
      "iat",
      "id_token",
      "iss",
    ]);
  });

  it("may be used again within its minute", async () => {
    const { check, credential } = await setUp();
    const signed = await credential({ signedAt: secondsBefore(noon, 50) });

    expect(await check(signed)).toMatchObject({ kind: "user" });
    expect(await check(signed)).toMatchObject({ kind: "user" });
  });
});

describe("an App refuses a credential", () => {
  it("when it has no public key", async () => {
    const { credential } = await setUp();
    const { check } = await setUp({ publicKeys: undefined });

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "not-configured",
    });
  });

  it("signed by a key that isn't the Shell's", async () => {
    const { check, credential } = await setUp();
    const other = await keyPair();

    expect(
      await check(await credential({ privateKey: other.privateKey })),
    ).toEqual({ kind: "refused", reason: "assertion" });
  });

  it("that isn't a credential at all", async () => {
    const { check } = await setUp();

    expect(await check("not-a-credential")).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("addressed to another App", async () => {
    const { check, credential } = await setUp();

    expect(await check(await credential({ app: "account" }))).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("addressed to another stage", async () => {
    const { check, credential } = await setUp();

    expect(await check(await credential({ stage: "production" }))).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("signed more than a minute ago", async () => {
    const { check, credential } = await setUp();

    expect(
      await check(await credential({ signedAt: secondsBefore(noon, 70) })),
    ).toEqual({ kind: "refused", reason: "assertion" });
  });

  it("that claims a longer life than a minute", async () => {
    const { check, key, auth0 } = await setUp();
    const issuedAt = noon.getTime() / 1000 - 600;
    const longLived = await new SignJWT({
      id_token: await auth0.idToken("shell-client", alice, "sid-1", {
        issuedAt: secondsBefore(noon, 600),
      }),
    })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer("poc:shell")
      .setAudience("poc:qa:worker")
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 3600)
      .sign(await importPKCS8(key.privateKey, "ES256"));

    expect(await check(longLived)).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("from an issuer that isn't the Shell", async () => {
    const { check, key, auth0 } = await setUp();
    const issuedAt = noon.getTime() / 1000;
    const fromElsewhere = await new SignJWT({
      id_token: await auth0.idToken("shell-client", alice, "sid-1", {
        issuedAt: noon,
      }),
    })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer("poc:worker")
      .setAudience("poc:qa:worker")
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 60)
      .sign(await importPKCS8(key.privateKey, "ES256"));

    expect(await check(fromElsewhere)).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("whose ID token Auth0 didn't sign", async () => {
    const { check, credential } = await setUp();
    // The same tenant's name, with keys of its own.
    const forger = await fakeAuth0("auth.example");
    const idToken = await forger.idToken("shell-client", alice, "sid-1", {
      issuedAt: noon,
    });

    expect(await check(await credential({ idToken }))).toEqual({
      kind: "refused",
      reason: "id-token",
    });
  });

  it("whose ID token is another tenant's", async () => {
    const other = await fakeAuth0("other.example");
    // Its keys are the ones the check finds, so only the issuer is wrong.
    const { check, credential } = await setUp({
      customFetch: (input, init) =>
        other.customFetch(
          String(input instanceof Request ? input.url : input).replace(
            "auth.example",
            "other.example",
          ),
          init,
        ),
    });
    const idToken = await other.idToken("shell-client", alice, "sid-1", {
      issuedAt: noon,
    });

    expect(await check(await credential({ idToken }))).toEqual({
      kind: "refused",
      reason: "id-token",
    });
  });

  it("whose ID token was issued to another client, such as an App's own", async () => {
    const { auth0, check, credential } = await setUp();
    const idToken = await auth0.idToken("worker-client", alice, "sid-1", {
      issuedAt: noon,
    });

    expect(await check(await credential({ idToken }))).toEqual({
      kind: "refused",
      reason: "id-token",
    });
  });

  it("whose ID token has no sid", async () => {
    const { auth0, check, credential } = await setUp();
    const idToken = await auth0.idToken("shell-client", alice, null, {
      issuedAt: noon,
    });

    expect(await check(await credential({ idToken }))).toEqual({
      kind: "refused",
      reason: "id-token",
    });
  });

  it("whose ID token is older than the Session's hour and a reply's 120 seconds, though its own expiry is hours off", async () => {
    const { auth0, check, credential } = await setUp();
    const issued = (secondsAgo: number) =>
      auth0.idToken("shell-client", alice, "sid-1", {
        issuedAt: secondsBefore(noon, secondsAgo),
      });

    expect(
      await check(await credential({ idToken: await issued(3600 + 120) })),
    ).toMatchObject({ kind: "user" });
    expect(
      await check(await credential({ idToken: await issued(3600 + 121) })),
    ).toEqual({ kind: "refused", reason: "session-over" });
  });

  it("when Auth0's keys can't be fetched", async () => {
    const { check, credential } = await setUp({
      customFetch: async () => new Response("Down", { status: 503 }),
    });

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "unavailable",
    });
  });

  it("whose Session has been signed out", async () => {
    const { check, credential, record } = await setUp();
    record.ended.add("sid-1");

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "signed-out",
    });
  });

  it("when the sign-out record can't be read", async () => {
    const { check, credential } = await setUp({
      record: {
        hasEnded: async () => {
          throw new Error("DynamoDB is down");
        },
      },
    });

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "unavailable",
    });
  });

  it("when Impersonation is on and its record can't be read", async () => {
    const { check, credential } = await setUp({
      impersonations: {
        read: async () => {
          throw new Error("DynamoDB is down");
        },
      },
    });

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "unavailable",
    });
  });
});

describe("a credential during an Impersonation", () => {
  const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

  function impersonating(
    running: Record<string, typeof bob>,
  ): Pick<ImpersonationRecord, "read"> {
    return { read: async (sid) => running[sid] };
  }

  it("yields the Impersonated User, and the Impersonator too", async () => {
    const { check, credential } = await setUp({
      impersonations: impersonating({ "sid-1": bob }),
    });

    expect(await check(await credential())).toEqual({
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

  it("yields the Session's own User when none is running in it", async () => {
    const { check, credential } = await setUp({
      impersonations: impersonating({ "sid-2": bob }),
    });

    expect(await check(await credential())).toEqual({
      kind: "user",
      sid: "sid-1",
      user: { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
    });
  });

  it("isn't looked up for a Session that has been signed out", async () => {
    const read = vi.fn(async () => bob);
    const { check, credential, record } = await setUp({
      impersonations: { read },
    });
    record.ended.add("sid-1");

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "signed-out",
    });
    expect(read).not.toHaveBeenCalled();
  });
});

describe("the credential's key list", () => {
  it("accepts a credential signed by any key in it, so a key can rotate", async () => {
    const next = await keyPair();
    const first = await setUp();
    const { check } = await setUp({
      publicKeys: [first.key.publicKey, next.publicKey],
      customFetch: first.auth0.customFetch,
    });

    expect(await check(await first.credential())).toMatchObject({
      kind: "user",
    });
    expect(
      await check(await first.credential({ privateKey: next.privateKey })),
    ).toMatchObject({ kind: "user" });
  });

  it("is read from the link's JSON list", () => {
    expect(parsePublicKeys('["first","next"]')).toEqual(["first", "next"]);
  });

  it.each(["", "[]", "{}", '"key"', "[1]", "not json"])(
    "is nothing when the link holds %j",
    (value) => {
      expect(parsePublicKeys(value)).toBeUndefined();
    },
  );
});

describe("the credential is never logged", () => {
  it("whether it's accepted or refused", async () => {
    const logged: unknown[][] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => {
        logged.push(args);
      });
    }
    const { check, credential, record } = await setUp();
    const other = await keyPair();
    const good = await credential();

    await check(good);
    await check(await credential({ privateKey: other.privateKey }));
    await check(await credential({ app: "account" }));
    record.ended.add("sid-1");
    await check(good);
    const failing = await setUp({
      record: {
        hasEnded: async () => {
          throw new Error("DynamoDB is down");
        },
      },
    });
    await failing.check(await failing.credential());

    expect(logged).toEqual([]);
  });
});
