import {
  decodeJwt,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
  importPKCS8,
  SignJWT,
} from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthClient } from "./auth";
import { signCredential } from "./credential";
import { fakeAuth0 } from "./fake-auth0";
import { signGatewayCredential } from "./gateway-credential";

const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };
const audience = "https://tools.example";
const clientId = "gateway-client";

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

type Options = Parameters<typeof createAuthClient>[0];

/**
 * Auth0, the Shell's and the gateway's signing keys, and Worker on `qa`,
 * which checks both kinds of credential. Its records are never to be read
 * for the gateway's, so reading either is counted.
 */
async function setUp(options: Partial<Options> = {}) {
  const auth0 = await fakeAuth0("auth.example");
  const shell = await keyPair();
  const gateway = await keyPair();
  const hasEnded = vi.fn(async () => false);
  const read = vi.fn(async () => undefined);
  const worker = createAuthClient({
    name: "worker",
    role: { kind: "app", shellUrl: "https://shell.example" },
    url: "https://worker.example",
    stage: "qa",
    auth0: { domain: "auth.example", shellClientId: "shell-client" },
    client: {
      clientId: "worker-client",
      clientSecret: "worker-secret",
      cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
    },
    signOutRecord: { name: "sign-out-record" },
    record: { hasEnded, end: async () => {} },
    impersonatable: ["bob@example.com"],
    impersonations: { read, start: async () => {}, end: async () => {} },
    userLookup: { byEmail: async () => [] },
    credential: { publicKeys: JSON.stringify([shell.publicKey]) },
    gatewayCredential: {
      publicKeys: JSON.stringify([gateway.publicKey]),
      audience,
      clientId,
    },
    customFetch: auth0.customFetch,
    ...options,
  })!;

  /** One the gateway signs for Alice's call to Worker, unless told otherwise. */
  async function credential({
    accessToken,
    ...signed
  }: Partial<Parameters<typeof signGatewayCredential>[0]> = {}) {
    return signGatewayCredential({
      privateKey: gateway.privateKey,
      stage: "qa",
      app: "worker",
      accessToken:
        accessToken ?? (await auth0.accessToken(alice, { audience, clientId })),
      ...signed,
    });
  }

  return {
    auth0,
    shell,
    gateway,
    records: { hasEnded, read },
    check: worker.checkCredential,
    credential,
  };
}

const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the credential the gateway signs", () => {
  it("gives the App the User the swapped token names, from the gateway, with no sid, and reads neither record", async () => {
    const { check, credential, records } = await setUp();

    const checked = await check(await credential());

    expect(checked).toEqual({
      kind: "user",
      from: "gateway",
      user: {
        id: "auth0|alice",
        name: "alice@example.com",
        email: "alice@example.com",
      },
    });
    expect(checked).not.toHaveProperty("sid");
    expect(records.hasEnded).not.toHaveBeenCalled();
    expect(records.read).not.toHaveBeenCalled();
  });

  it("is addressed to one App on one stage for a minute, and makes no claim of its own about the User", async () => {
    const { credential } = await setUp();

    const { iat, ...claims } = decodeJwt(
      await credential({ accessToken: "the-token" }),
    );

    expect(claims).toEqual({
      iss: "poc:gateway",
      aud: "poc:qa:worker",
      exp: iat! + 60,
      access_token: "the-token",
    });
  });

  it("is accepted from any key in the list, so a key can rotate", async () => {
    const [first, next] = [await keyPair(), await keyPair()];
    const { check, credential } = await setUp({
      gatewayCredential: {
        publicKeys: JSON.stringify([first.publicKey, next.publicKey]),
        audience,
        clientId,
      },
    });

    for (const { privateKey } of [first, next]) {
      expect(await check(await credential({ privateKey }))).toMatchObject({
        kind: "user",
      });
    }
  });
});

describe("an App refuses the gateway's credential", () => {
  const refused = (reason: string) => ({ kind: "refused", reason });

  it.each([
    ["addressed to another App", { app: "account" }],
    ["addressed to another stage", { stage: "production" }],
    ["signed more than a minute ago", { now: secondsAgo(70) }],
  ])("%s", async (_, signed) => {
    const { check, credential } = await setUp();

    expect(await check(await credential(signed))).toEqual(refused("assertion"));
  });

  it("signed by another key", async () => {
    const { check, credential } = await setUp();
    const { privateKey } = await keyPair();

    expect(await check(await credential({ privateKey }))).toEqual(
      refused("assertion"),
    );
  });

  it.each([
    ["meant for another API", { audience: "https://gateway.example" }],
    ["issued to another client", { clientId: "claude" }],
    ["that has expired", { issuedAt: secondsAgo(610) }],
  ])("whose token is one %s", async (_, token) => {
    const { auth0, check, credential } = await setUp();
    const accessToken = await auth0.accessToken(alice, {
      audience,
      clientId,
      ...token,
    });

    expect(await check(await credential({ accessToken }))).toEqual(
      refused("access-token"),
    );
  });

  it.each([undefined, ""])("whose token's email is %j", async (email) => {
    const { auth0, check, credential } = await setUp();
    const accessToken = await auth0.accessToken(
      { sub: alice.sub, email },
      { audience, clientId },
    );

    expect(await check(await credential({ accessToken }))).toEqual(
      refused("access-token"),
    );
  });

  it.each([
    ["Auth0 didn't sign", "auth.example"],
    ["another tenant issued", "other.example"],
  ])("whose token %s", async (_, domain) => {
    const { check, credential } = await setUp();
    const accessToken = await (
      await fakeAuth0(domain)
    ).accessToken(alice, { audience, clientId });

    expect(await check(await credential({ accessToken }))).toEqual(
      refused("access-token"),
    );
  });

  it("whose token is another tenant's, though the keys fetched are its own", async () => {
    const other = await fakeAuth0("other.example");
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
    const accessToken = await other.accessToken(alice, { audience, clientId });

    expect(await check(await credential({ accessToken }))).toEqual(
      refused("access-token"),
    );
  });

  it("when Auth0's keys can't be fetched", async () => {
    const { check, credential } = await setUp({
      customFetch: async () => new Response("Down", { status: 503 }),
    });

    expect(await check(await credential())).toEqual(refused("unavailable"));
  });

  it.each([
    ["no link", undefined],
    // As `platformLinks()` rebuilds it where the platform publishes none.
    ["an empty link", { publicKeys: "", audience: "", clientId: "" }],
  ])(
    "on a stage without the gateway (%s), and still takes the Shell's",
    async (_, gatewayCredential) => {
      const { auth0, shell, check, credential } = await setUp({
        gatewayCredential,
      });

      expect(await check(await credential())).toEqual(
        refused("not-configured"),
      );
      expect(
        await check(
          await signCredential({
            privateKey: shell.privateKey,
            stage: "qa",
            app: "worker",
            idToken: await auth0.idToken("shell-client", alice, "sid-1"),
          }),
        ),
      ).toMatchObject({ kind: "user", sid: "sid-1" });
    },
  );

  it.each(["audience", "clientId"] as const)(
    "where it has the key but no %s",
    async (missing) => {
      const { publicKey, privateKey } = await keyPair();
      const { check, credential } = await setUp({
        gatewayCredential: {
          publicKeys: JSON.stringify([publicKey]),
          audience,
          clientId,
          [missing]: "",
        },
      });

      expect(await check(await credential({ privateKey }))).toEqual(
        refused("not-configured"),
      );
    },
  );
});

describe("the Shell's key and the gateway's", () => {
  /** An assertion for Worker on `qa` with `issuer`, carrying both tokens. */
  async function forged(
    { auth0 }: Awaited<ReturnType<typeof setUp>>,
    privateKey: string,
    issuer: string,
  ) {
    return new SignJWT({
      id_token: await auth0.idToken("shell-client", alice, "sid-1"),
      access_token: await auth0.accessToken(alice, { audience, clientId }),
    })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer(issuer)
      .setAudience("poc:qa:worker")
      .setIssuedAt()
      .setExpirationTime("60s")
      .sign(await importPKCS8(privateKey, "ES256"));
  }

  it("each sign only as themselves", async () => {
    const made = await setUp();
    const { check, shell, gateway } = made;
    const signedBy = async (key: { privateKey: string }, issuer: string) =>
      check(await forged(made, key.privateKey, issuer));

    // The one that shows the rest are refused for the key alone.
    expect(await signedBy(shell, "poc:shell")).toMatchObject({ sid: "sid-1" });
    expect(await signedBy(gateway, "poc:gateway")).toMatchObject({
      kind: "user",
    });

    const refused = { kind: "refused", reason: "assertion" };
    expect(await signedBy(gateway, "poc:shell")).toEqual(refused);
    expect(await signedBy(shell, "poc:gateway")).toEqual(refused);
  });
});

describe("the gateway's credential is never logged", () => {
  it("whether it's accepted or refused", async () => {
    const logged: unknown[][] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => {
        logged.push(args);
      });
    }
    const { check, credential } = await setUp();

    await check(await credential());
    await check(await credential({ app: "account" }));
    await check(await credential({ accessToken: "not-a-token" }));

    expect(logged).toEqual([]);
  });
});
