import { decodeJwt, exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";

import { credentialCheck, signCredential } from "./credential";
import { fakeAuth0 } from "./fake-auth0";
import { homeCredentialCheck, signHomeCredential } from "./home-credential";

const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

/** The moment each test's check is made. */
const noon = new Date("2026-12-18T12:00:00Z");

const secondsBefore = (seconds: number) =>
  new Date(noon.getTime() - seconds * 1000);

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
 * Home's signing key, Auth0, and Time's check on `qa`, made at `noon`.
 * `credential` is one Home signs for Alice's Session `sid-1`, which began a
 * minute before, unless told otherwise.
 */
async function setUp(
  options: Partial<Parameters<typeof homeCredentialCheck>[0]> = {},
) {
  const auth0 = await fakeAuth0("auth.example");
  const key = await keyPair();
  const ended = new Set<string>();
  const shared = {
    app: "time",
    stage: "qa",
    record: { hasEnded: async (sid: string) => ended.has(sid) },
    customFetch: auth0.customFetch,
    now: () => noon,
  };
  const link = {
    publicKeys: JSON.stringify([key.publicKey]),
    clientId: "home-client",
  };
  const check = homeCredentialCheck({
    ...shared,
    link,
    auth0Domain: "auth.example",
    ...options,
  });

  async function credential({
    clientId = "home-client",
    sid = "sid-1",
    issuedSecondsAgo = 60,
    ...signed
  }: {
    clientId?: string;
    sid?: string | null;
    issuedSecondsAgo?: number;
  } & Partial<Parameters<typeof signHomeCredential>[0]> = {}) {
    return signHomeCredential({
      privateKey: key.privateKey,
      stage: "qa",
      app: "time",
      now: noon,
      idToken: await auth0.idToken(clientId, alice, sid, {
        issuedAt: secondsBefore(issuedSecondsAgo),
      }),
      ...signed,
    });
  }

  return { auth0, key, link, shared, ended, check, credential };
}

describe("the credential Home signs", () => {
  it("gives the App the User and sid of Home's ID token", async () => {
    const { check, credential } = await setUp();

    expect(await check(await credential())).toEqual({
      kind: "user",
      sid: "sid-1",
      user: { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
    });
  });

  it("is Home's, for one App on one stage, for a minute, and names no User itself", async () => {
    const { credential } = await setUp();

    expect(decodeJwt(await credential())).toEqual({
      iss: "home",
      aud: "poc:qa:time",
      iat: noon.getTime() / 1000,
      exp: noon.getTime() / 1000 + 60,
      id_token: expect.any(String),
    });
  });

  it("gives the Impersonated User during an Impersonation, with the Impersonator", async () => {
    const { check, credential } = await setUp({
      impersonations: {
        read: async (sid) => (sid === "sid-1" ? bob : undefined),
      },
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

  it("is good by any key in the list, so a key can rotate", async () => {
    const next = await keyPair();
    const { key } = await setUp();
    const { check, credential } = await setUp({
      link: {
        publicKeys: JSON.stringify([key.publicKey, next.publicKey]),
        clientId: "home-client",
      },
    });

    for (const { privateKey } of [key, next]) {
      expect(await check(await credential({ privateKey }))).toMatchObject({
        kind: "user",
      });
    }
  });
});

describe("an App refuses Home's credential", () => {
  it.each([
    ["addressed to another App", { app: "entities" }, "assertion"],
    ["addressed to another stage", { stage: "johnny" }, "assertion"],
    ["signed over a minute ago", { now: secondsBefore(70) }, "assertion"],
    [
      "whose ID token is another client's, the Shell's included",
      { clientId: "shell-client" },
      "id-token",
    ],
    ["whose ID token has no sid", { sid: null }, "id-token"],
    [
      "whose ID token is older than a Session and its 120 seconds",
      { issuedSecondsAgo: 3600 + 121 },
      "session-over",
    ],
  ])("%s", async (_, wrong, reason) => {
    const { check, credential } = await setUp();

    expect(await check(await credential(wrong))).toEqual({
      kind: "refused",
      reason,
    });
  });

  it("signed by another key", async () => {
    const { check, credential } = await setUp();
    const { privateKey } = await keyPair();

    expect(await check(await credential({ privateKey }))).toEqual({
      kind: "refused",
      reason: "assertion",
    });
  });

  it("whose Session has been signed out", async () => {
    const { check, credential, ended } = await setUp();
    ended.add("sid-1");

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "signed-out",
    });
  });

  // An External App's link is rebuilt empty until the platform publishes it.
  it.each([
    ["without the link", undefined],
    ["with an empty link", { publicKeys: "", clientId: "" }],
    ["without Home's client id", { publicKeys: '["a-key"]', clientId: "" }],
  ])("%s", async (_, link) => {
    const { credential } = await setUp();
    const { check } = await setUp({ link });

    expect(await check(await credential())).toEqual({
      kind: "refused",
      reason: "not-configured",
    });
  });
});

describe("Home and the Shell can't sign as each other", () => {
  it("even with the other's key", async () => {
    const { auth0, key, link, shared, check, credential } = await setUp();
    const checkShells = credentialCheck({
      ...shared,
      publicKeys: JSON.parse(link.publicKeys) as string[],
      auth0: { domain: "auth.example", shellClientId: "home-client" },
    });
    const shells = await signCredential({
      privateKey: key.privateKey,
      stage: "qa",
      app: "time",
      now: noon,
      idToken: await auth0.idToken("home-client", alice, "sid-1", {
        issuedAt: noon,
      }),
    });

    const refused = { kind: "refused", reason: "assertion" };
    expect(await check(shells)).toEqual(refused);
    expect(await checkShells(await credential())).toEqual(refused);
  });
});
