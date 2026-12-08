import { createHash } from "node:crypto";

import { databaseConnection } from "@poc/auth/core/connection";
import { testDb } from "@poc/db/testing";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types";
import { authenticationClient } from "../lib/authentication.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant } from "../test/auth0";
import { createSettingsData, type SettingsDeps } from "./settings.server";

const db = await testDb<DB>();

const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: ["administrator"],
};

/**
 * A User of their own for each test, since the file's tests share its
 * database.
 */
function someone(name: string) {
  return { id: `auth0|${name}`, name, email: `${name}@example.com`, roles: [] };
}

const domain = "tenant.auth0.test";
const clientId = "settings-client";

/** 10:00 on the day, and `seconds` after it. */
const at = (seconds = 0) => new Date(Date.UTC(2026, 11, 8, 10, 0, seconds));

/** Settings' data for `deps.user` (ada), on this file's database, at `now`. */
function settingsAt(now: Date, deps: Partial<SettingsDeps> = {}) {
  return createSettingsData({
    user: ada,
    db,
    authentication: authenticationClient({ domain, clientId }),
    now: () => now,
    impersonating: false,
    ...deps,
  });
}

/** A fake tenant holding ada, and Settings' client for it. */
function tenant() {
  const auth0 = fakeAuth0Tenant({
    domain,
    users: [
      {
        user_id: ada.id,
        email: ada.email,
        name: ada.name,
        email_verified: true,
      },
    ],
  });
  const management = managementClient({
    domain,
    clientId: "settings-management",
    clientSecret: "secret",
  });
  return { auth0, management };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("me", () => {
  it("gives the User's name and email", async () => {
    expect(await settingsAt(at()).me()).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
  });
});

describe("the password link", () => {
  it("asks Auth0 to email the User the link to set a new password, on the database connection, as Settings' sign-in client", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    const settings = settingsAt(at(), { user: someone("bob") });

    expect(await settings.sendPasswordLink()).toEqual({
      ok: true,
      value: { waitSeconds: 60 },
    });

    expect(auth0.passwordEmails).toEqual([
      {
        client_id: clientId,
        email: "bob@example.com",
        connection: databaseConnection,
      },
    ]);
  });

  it("offers it to a User who never asked, with no wait", async () => {
    const carol = someone("carol");

    expect(await settingsAt(at(), { user: carol }).passwordLink()).toEqual({
      email: "carol@example.com",
      waitSeconds: 0,
      impersonating: false,
    });
  });

  it("refuses another within 60 seconds, sending nothing, and says how long is left", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    const dan = someone("dan");
    await settingsAt(at(), { user: dan }).sendPasswordLink();

    const later = settingsAt(at(45), { user: dan });

    expect(await later.sendPasswordLink()).toEqual({
      ok: false,
      failure: "tooSoon",
    });
    expect(await later.passwordLink()).toMatchObject({ waitSeconds: 15 });
    expect(auth0.passwordEmails).toHaveLength(1);
  });

  it("sends another once 60 seconds have passed", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    const erin = someone("erin");
    await settingsAt(at(), { user: erin }).sendPasswordLink();

    const later = settingsAt(at(60), { user: erin });

    expect(await later.passwordLink()).toMatchObject({ waitSeconds: 0 });
    expect(await later.sendPasswordLink()).toMatchObject({ ok: true });
    expect(auth0.passwordEmails).toHaveLength(2);
    expect(await later.passwordLink()).toMatchObject({ waitSeconds: 60 });
  });

  it("sends one, not two, when two servers are asked at once", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    const fay = someone("fay");

    const results = await Promise.all([
      settingsAt(at(), { user: fay }).sendPasswordLink(),
      settingsAt(at(), { user: fay }).sendPasswordLink(),
    ]);

    expect(results.map((result) => result.ok).sort()).toEqual([false, true]);
    expect(auth0.passwordEmails).toHaveLength(1);
  });

  it("keeps each User's wait their own", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    await settingsAt(at(), { user: someone("gus") }).sendPasswordLink();

    const hal = settingsAt(at(1), { user: someone("hal") });

    expect(await hal.passwordLink()).toMatchObject({ waitSeconds: 0 });
    expect(await hal.sendPasswordLink()).toMatchObject({ ok: true });
    expect(auth0.passwordEmails.map(({ email }) => email)).toEqual([
      "gus@example.com",
      "hal@example.com",
    ]);
  });

  it("throws when Auth0 fails, and lets the User ask again at once", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    const ivy = settingsAt(at(), { user: someone("ivy") });
    auth0.refuseNext(429);

    await expect(ivy.sendPasswordLink()).rejects.toThrow(/429/);

    expect(await ivy.passwordLink()).toMatchObject({ waitSeconds: 0 });
    expect(await ivy.sendPasswordLink()).toMatchObject({ ok: true });
    expect(auth0.passwordEmails).toHaveLength(1);
  });

  it("refuses during an Impersonation, sending nothing, and says so", async () => {
    const auth0 = fakeAuth0Tenant({ domain });
    const jo = settingsAt(at(), { user: someone("jo"), impersonating: true });

    expect(await jo.sendPasswordLink()).toEqual({
      ok: false,
      failure: "impersonating",
    });
    expect(await jo.passwordLink()).toEqual({
      email: "jo@example.com",
      waitSeconds: 0,
      impersonating: true,
    });
    expect(auth0.passwordEmails).toEqual([]);
  });
});

describe("rename", () => {
  it("sets the User's name in Auth0", async () => {
    const { auth0, management } = tenant();
    const settings = settingsAt(at(), { management });

    expect(await settings.rename("Augusta Ada King")).toEqual({ ok: true });

    expect(auth0.users[0].name).toBe("Augusta Ada King");
  });

  it.each([
    ["empty", ""],
    ["only spaces", " \t "],
  ])("refuses a name that's %s, leaving Auth0 untouched", async (_, name) => {
    const { auth0, management } = tenant();
    const settings = settingsAt(at(), { management });

    expect(await settings.rename(name)).toEqual({
      ok: false,
      error: "Enter a name.",
    });

    expect(auth0.requests).toEqual([]);
    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("saves the name without the spaces around it", async () => {
    const { auth0, management } = tenant();
    const settings = settingsAt(at(), { management });

    await settings.rename("  Augusta Ada King ");

    expect(auth0.users[0].name).toBe("Augusta Ada King");
  });

  it("refuses during an Impersonation, leaving the Impersonated User's name be", async () => {
    const { auth0, management } = tenant();
    const settings = settingsAt(at(), { impersonating: true, management });

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      error: "You can't change the name of a User you're signed in as.",
    });

    expect(auth0.requests).toEqual([]);
    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("changes only the Auth0 User's name: nothing else, so no Worker record's", async () => {
    const { auth0, management } = tenant();
    const settings = settingsAt(at(), { management });

    await settings.rename("Augusta Ada King");

    expect(auth0.requests).toEqual(["PATCH /api/v2/users/auth0|ada"]);
    expect(auth0.bodies).toEqual([{ name: "Augusta Ada King" }]);
  });

  it("says so when Auth0 refuses, leaving the name as it was", async () => {
    const { auth0, management } = tenant();
    auth0.refuseNext(429, "PATCH");
    const settings = settingsAt(at(), { management });

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      error: "Something went wrong. Try again.",
    });

    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("says it isn't set up on a stage without a Management API client", async () => {
    const settings = settingsAt(at());

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      error: "Changing your name isn't set up here.",
    });
  });
});

describe("an Email change", () => {
  const apiUrl = "http://novu.test";
  const secretKey = "sk_test";
  const shellUrl = "https://platform.example";
  /** 10:00, and a sign-in a minute before it, so a recent one. */
  const now = at();
  const recently = new Date(now.getTime() - 60_000);

  /**
   * A tenant holding `user` and grace (`grace@example.com`), Novu, and
   * Settings' data for `user`, on a stage with its own tenant, at `when`.
   */
  function changing(
    user: ReturnType<typeof someone>,
    deps: Partial<SettingsDeps> = {},
    when = now,
  ) {
    const novu = fakeNovu({ apiUrl, secretKey });
    const auth0 = fakeAuth0Tenant({
      domain,
      users: [
        {
          user_id: user.id,
          email: user.email,
          name: user.name,
          email_verified: true,
        },
        {
          user_id: "auth0|grace",
          email: "grace@example.com",
          name: "Grace",
          email_verified: true,
        },
      ],
    });
    const management = managementClient({
      domain,
      clientId: "settings-management",
      clientSecret: "secret",
    });
    const settings = settingsAt(when, {
      user,
      management,
      novu: { apiUrl, secretKey },
      shellUrl,
      sharesDevTenant: false,
      ...deps,
    });
    return { novu, auth0, settings };
  }

  /** The confirmation link a trigger to Novu carries. */
  function linkIn(trigger: Record<string, unknown>) {
    return new URL((trigger.payload as { link: string }).link);
  }

  /** The User's changes, oldest first, as the database holds them. */
  function changesOf(user: { id: string }) {
    return db
      .selectFrom("emailChanges")
      .selectAll()
      .where("userId", "=", user.id)
      .orderBy("id")
      .execute();
  }

  it("keeps it pending for 24 hours, and shows it on the User", async () => {
    const kay = someone("kay");
    const { settings } = changing(kay);

    expect(
      await settings.startEmailChange("kay.new@example.com", {
        authTime: recently,
      }),
    ).toEqual({
      ok: true,
      value: {
        newEmail: "kay.new@example.com",
        expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
      },
    });
    expect(await settings.me()).toEqual({
      name: "kay",
      email: "kay@example.com",
      emailChange: {
        newEmail: "kay.new@example.com",
        expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
      },
    });
  });

  it("emails the new address the confirmation page's Shell URL, and when it expires, by the critical workflow", async () => {
    const lee = someone("lee");
    const { novu, settings } = changing(lee);

    await settings.startEmailChange("lee.new@example.com", {
      authTime: recently,
    });

    expect(novu.triggers).toEqual([
      {
        name: "email-change-confirmation",
        to: {
          subscriberId: "lee.new@example.com",
          email: "lee.new@example.com",
        },
        transactionId: expect.any(String),
        payload: {
          link: expect.any(String),
          expiresAt: "9 Dec 2026, 10:00 UTC",
        },
      },
    ]);
    const link = linkIn(novu.triggers[0]);
    expect(link.origin + link.pathname).toBe(
      `${shellUrl}/settings/info/confirm-email`,
    );
    expect(link.searchParams.get("token")).toMatch(/^[\w-]{43}$/);
  });

  it("keeps the link's token only as its SHA-256", async () => {
    const max = someone("max");
    const { novu, settings } = changing(max);

    await settings.startEmailChange("max.new@example.com", {
      authTime: recently,
    });

    const token = linkIn(novu.triggers[0]).searchParams.get("token")!;
    const [change] = await changesOf(max);
    expect(change.tokenHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(Object.values(change)).not.toContain(token);
  });

  it("takes the new email trimmed and lowercased", async () => {
    const ned = someone("ned");
    const { novu, settings } = changing(ned);

    await settings.startEmailChange("  Ned.New@Example.COM ", {
      authTime: recently,
    });

    expect((await settings.me()).emailChange?.newEmail).toBe(
      "ned.new@example.com",
    );
    expect(novu.triggers[0].to).toEqual({
      subscriberId: "ned.new@example.com",
      email: "ned.new@example.com",
    });
  });

  it("replaces a pending change with a new one, so only the latest link works", async () => {
    const olga = someone("olga");
    const { novu, settings } = changing(olga);

    await settings.startEmailChange("olga.one@example.com", {
      authTime: recently,
    });
    await settings.startEmailChange("olga.two@example.com", {
      authTime: recently,
    });

    expect((await settings.me()).emailChange?.newEmail).toBe(
      "olga.two@example.com",
    );
    expect(
      (await changesOf(olga)).map(({ newEmail, state }) => [newEmail, state]),
    ).toEqual([
      ["olga.one@example.com", "replaced"],
      ["olga.two@example.com", "pending"],
    ]);
    expect(novu.triggers.map(({ to }) => to)).toEqual([
      { subscriberId: "olga.one@example.com", email: "olga.one@example.com" },
      { subscriberId: "olga.two@example.com", email: "olga.two@example.com" },
    ]);
  });

  it("keeps one pending change when two are started at once", async () => {
    const pat = someone("pat");
    const { settings } = changing(pat);

    await Promise.allSettled([
      settings.startEmailChange("pat.one@example.com", { authTime: recently }),
      settings.startEmailChange("pat.two@example.com", { authTime: recently }),
    ]);

    expect(
      (await changesOf(pat)).filter(({ state }) => state === "pending"),
    ).toHaveLength(1);
  });

  it("cancels a pending change, which the User then no longer shows", async () => {
    const quinn = someone("quinn");
    const { settings } = changing(quinn);
    await settings.startEmailChange("quinn.new@example.com", {
      authTime: recently,
    });

    expect(await settings.cancelEmailChange()).toEqual({
      ok: true,
      value: undefined,
    });

    expect((await settings.me()).emailChange).toBeUndefined();
    expect((await changesOf(quinn)).map(({ state }) => state)).toEqual([
      "cancelled",
    ]);
  });

  it("refuses to cancel during an Impersonation, leaving the change pending", async () => {
    const rae = someone("rae");
    await changing(rae).settings.startEmailChange("rae.new@example.com", {
      authTime: recently,
    });

    const impersonated = changing(rae, { impersonating: true }).settings;

    expect(await impersonated.cancelEmailChange()).toEqual({
      ok: false,
      failure: "impersonating",
    });
    expect((await impersonated.me()).emailChange?.newEmail).toBe(
      "rae.new@example.com",
    );
  });

  it("stops showing a change once its 24 hours are up", async () => {
    const sam = someone("sam");
    await changing(sam).settings.startEmailChange("sam.new@example.com", {
      authTime: recently,
    });

    const nearly = changing(sam, {}, new Date(Date.UTC(2026, 11, 9, 9, 59)));
    const later = changing(sam, {}, new Date(Date.UTC(2026, 11, 9, 10, 0)));

    expect((await nearly.settings.me()).emailChange).toBeDefined();
    expect((await later.settings.me()).emailChange).toBeUndefined();
  });

  // Each refusal is checked before the ones after it, so each case breaks
  // every rule after its own too: an Impersonation, a stale sign-in, a
  // malformed email.
  it.each([
    [
      "on a stage that shares the dev tenant",
      { sharesDevTenant: true, impersonating: true },
      undefined,
      "not an email",
      "devTenant",
    ],
    [
      "during an Impersonation",
      { impersonating: true },
      undefined,
      "not an email",
      "impersonating",
    ],
    [
      "when the User signed in over 5 minutes ago",
      {},
      new Date(now.getTime() - 5 * 60_000 - 1000),
      "not an email",
      "signInAgain",
    ],
    [
      "when it's not known when the User signed in",
      {},
      undefined,
      "not an email",
      "signInAgain",
    ],
    ["for a malformed email", {}, recently, "tia@example", "malformed"],
    ["for the User's own email", {}, recently, " TIA@example.com", "own"],
    [
      "for an email another User has",
      {},
      recently,
      "Grace@example.com",
      "inUse",
    ],
  ] as const)(
    "refuses %s, keeping and sending nothing",
    async (_, deps, authTime, newEmail, failure) => {
      const tia = someone("tia");
      const { novu, settings } = changing(tia, deps);

      expect(await settings.startEmailChange(newEmail, { authTime })).toEqual({
        ok: false,
        failure,
      });

      expect(await changesOf(tia)).toEqual([]);
      expect(novu.triggers).toEqual([]);
    },
  );

  it("takes a sign-in exactly 5 minutes ago as recent enough", async () => {
    const uma = someone("uma");
    const { settings } = changing(uma);

    expect(
      await settings.startEmailChange("uma.new@example.com", {
        authTime: new Date(now.getTime() - 5 * 60_000),
      }),
    ).toMatchObject({ ok: true });
  });

  it("isn't offered on a stage that shares the dev tenant", () => {
    expect(changing(someone("vic")).settings.emailChangeOffered).toBe(true);
    expect(
      changing(someone("vic"), { sharesDevTenant: true }).settings
        .emailChangeOffered,
    ).toBe(false);
  });

  it.each([
    ["a Management API client", { management: undefined }],
    ["Novu", { novu: undefined }],
    ["a Shell URL", { shellUrl: undefined }],
  ])("says it isn't set up on a stage without %s", async (_, deps) => {
    const wes = someone("wes");
    const { settings } = changing(wes, deps);

    expect(
      await settings.startEmailChange("wes.new@example.com", {
        authTime: recently,
      }),
    ).toEqual({ ok: false, failure: "notSetUp" });
    expect(await changesOf(wes)).toEqual([]);
  });

  it("throws when Novu fails, leaving the pending change as it was", async () => {
    const xia = someone("xia");
    const first = changing(xia);
    await first.settings.startEmailChange("xia.one@example.com", {
      authTime: recently,
    });
    first.novu.refuseNext(503, "POST", "/v1/events/trigger");

    await expect(
      first.settings.startEmailChange("xia.two@example.com", {
        authTime: recently,
      }),
    ).rejects.toThrow(/503/);

    expect((await first.settings.me()).emailChange?.newEmail).toBe(
      "xia.one@example.com",
    );
    expect((await changesOf(xia)).map(({ state }) => state)).toEqual([
      "pending",
    ]);
  });

  it("throws when Auth0's lookup fails, keeping and sending nothing", async () => {
    const yan = someone("yan");
    const { auth0, novu, settings } = changing(yan);
    auth0.refuseNext(429, "GET");

    await expect(
      settings.startEmailChange("yan.new@example.com", { authTime: recently }),
    ).rejects.toThrow(/429/);

    expect(await changesOf(yan)).toEqual([]);
    expect(novu.triggers).toEqual([]);
  });
});
