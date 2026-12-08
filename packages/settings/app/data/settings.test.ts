import { createHash } from "node:crypto";

import { databaseConnection } from "@poc/auth/core/connection";
import { testDb } from "@poc/db/testing";
import { type EmailChangedEvent, emailChangedDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types";
import { authenticationClient } from "../lib/authentication.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant } from "../test/auth0";
import {
  createSettingsData,
  type SettingsDeps,
  tokenHash,
} from "./settings.server";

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

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: true,
      value: undefined,
    });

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
      failure: "empty",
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
      failure: "impersonating",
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

  it("throws when Auth0 refuses, leaving the name as it was", async () => {
    const { auth0, management } = tenant();
    auth0.refuseNext(429, "PATCH");
    const settings = settingsAt(at(), { management });

    await expect(settings.rename("Augusta Ada King")).rejects.toThrow(/429/);

    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("says it isn't set up on a stage without a Management API client", async () => {
    const settings = settingsAt(at());

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      failure: "notSetUp",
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
    const all: Partial<SettingsDeps> = {
      user,
      management,
      novu: { apiUrl, secretKey },
      sendsEmail: true,
      shellUrl,
      sharesDevTenant: false,
      ...deps,
    };
    return {
      novu,
      auth0,
      settings: settingsAt(when, all),
      /** The same User's data, on the same tenant and Novu, at `later`. */
      at: (later: Date, more: Partial<SettingsDeps> = {}) =>
        settingsAt(later, { ...all, ...more }),
    };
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
      "on a stage that doesn't send email, which the link needs",
      { sendsEmail: false, impersonating: true },
      undefined,
      "not an email",
      "noEmail",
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

  it("is offered on a stage with its own tenant that sends email", () => {
    expect(changing(someone("vic")).settings.emailChangeOff).toBeUndefined();
  });

  it.each([
    ["shares the dev tenant", { sharesDevTenant: true }, "devTenant"],
    ["doesn't send email", { sendsEmail: false }, "noEmail"],
    [
      "shares the dev tenant and doesn't send email",
      { sharesDevTenant: true, sendsEmail: false },
      "devTenant",
    ],
  ] as const)("is off on a stage that %s", (_, deps, off) => {
    expect(changing(someone("vic"), deps).settings.emailChangeOff).toBe(off);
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

describe("confirming an Email change", () => {
  const apiUrl = "http://novu.test";
  const secretKey = "sk_test";
  const shellUrl = "https://platform.example";
  /** 10:00, and a sign-in a minute before it. */
  const now = at();
  const recently = new Date(now.getTime() - 60_000);
  /** 24 hours on from 10:00, when a link started then expires. */
  const expiry = new Date(Date.UTC(2026, 11, 9, 10, 0, 0));

  /**
   * A tenant holding `user` and grace (`grace@example.com`), Novu, and a
   * publisher, with `user`'s Email change to `<name>.new@example.com`
   * started at 10:00 on a stage with its own tenant. Gives the link's
   * token, the change's id, and `user`'s data at any time.
   */
  async function started(user: ReturnType<typeof someone>) {
    const novu = fakeNovu({ apiUrl, secretKey });
    const auth0 = fakeAuth0Tenant({
      domain,
      users: [
        {
          user_id: user.id,
          email: user.email.trim().toLowerCase(),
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
    const publisher = memoryPublisher<EmailChangedEvent>();
    const deps: Partial<SettingsDeps> = {
      user,
      management: managementClient({
        domain,
        clientId: "settings-management",
        clientSecret: "secret",
      }),
      novu: { apiUrl, secretKey },
      sendsEmail: true,
      shellUrl,
      sharesDevTenant: false,
      publisher,
    };
    const at = (when: Date, more: Partial<SettingsDeps> = {}) =>
      settingsAt(when, { ...deps, ...more });
    const { token, id } = await start(
      at(now),
      novu,
      `${user.name}.new@example.com`,
    );
    return { user, novu, auth0, publisher, token, id, at, settings: at(now) };
  }

  type Started = Awaited<ReturnType<typeof started>>;

  /**
   * Starts a change to `newEmail`, giving its link's token and its id, as
   * the database holds it.
   */
  async function start(
    settings: ReturnType<typeof settingsAt>,
    novu: ReturnType<typeof fakeNovu>,
    newEmail: string,
  ) {
    await settings.startEmailChange(newEmail, { authTime: recently });
    const trigger = novu.triggers.at(-1)!;
    const link = new URL((trigger.payload as { link: string }).link);
    const token = link.searchParams.get("token")!;
    const { id } = await db
      .selectFrom("emailChanges")
      .select("id")
      .where("tokenHash", "=", tokenHash(token))
      .executeTakeFirstOrThrow();
    return { token, id };
  }

  /** The Auth0 PATCHes the fake tenant was asked for. */
  const patches = (auth0: Started["auth0"]) =>
    auth0.requests.filter((request) => request.startsWith("PATCH"));

  it("shows the change waiting to be confirmed, with both emails", async () => {
    const abe = { ...someone("abe"), email: "Abe@Example.com" };
    const { settings, token } = await started(abe);

    expect(await settings.emailChangeToConfirm(token)).toEqual({
      ok: true,
      value: { oldEmail: "Abe@Example.com", newEmail: "abe.new@example.com" },
    });
  });

  it("changes the email in Auth0, verified and with no verification email, then announces Email changed, its emails trimmed and lowercased", async () => {
    const bea = { ...someone("bea"), email: " Bea@Example.com" };
    const { settings, auth0, publisher, token, id } = await started(bea);

    expect(await settings.confirmEmailChange(token)).toEqual({
      ok: true,
      value: { from: "bea@example.com", to: "bea.new@example.com" },
    });

    expect(auth0.users[0]).toMatchObject({
      email: "bea.new@example.com",
      email_verified: true,
    });
    expect(auth0.bodies.at(-1)).toEqual({
      email: "bea.new@example.com",
      email_verified: true,
      verify_email: false,
    });
    expect(publisher.published).toEqual([
      {
        source: "poc.settings",
        detailType: "Email changed",
        detail: {
          id,
          userId: bea.id,
          from: "bea@example.com",
          to: "bea.new@example.com",
          at: "2026-12-08T10:00:00.000Z",
        },
      },
    ]);
    expect(
      emailChangedDetail.safeParse(publisher.published[0].detail).success,
    ).toBe(true);
  });

  // The Inbox emails the old address with the Event's id as Novu's
  // `transactionId`, and Novu ignores a trigger whose `transactionId` it has
  // seen: so the confirmation email mustn't have taken it.
  it("keys the confirmation email apart from Email changed, so Novu sends the old address's email too", async () => {
    const ann = someone("ann");
    const { settings, novu, publisher, token } = await started(ann);

    await settings.confirmEmailChange(token);

    expect(
      novu.triggers.map(({ transactionId }) => transactionId),
    ).not.toContain(publisher.published[0].detail.id);
  });

  // Confirming sends no email itself, so a link sent before a stage stopped
  // sending email still confirms.
  it("confirms on a stage that has stopped sending email", async () => {
    const eli = someone("eli");
    const { at, token } = await started(eli);

    expect(
      await at(now, { sendsEmail: false }).confirmEmailChange(token),
    ).toMatchObject({ ok: true });
  });

  it("marks it confirmed, so it's no longer pending and its link says so", async () => {
    const cal = someone("cal");
    const { settings, auth0, publisher, token } = await started(cal);
    await settings.confirmEmailChange(token);

    expect(await settings.me()).not.toHaveProperty("emailChange");
    expect(await settings.emailChangeToConfirm(token)).toEqual({
      ok: false,
      failure: "confirmed",
    });
    expect(await settings.confirmEmailChange(token)).toEqual({
      ok: false,
      failure: "confirmed",
    });
    expect(patches(auth0)).toHaveLength(1);
    expect(publisher.published).toHaveLength(1);
  });

  it("announces once when confirmed twice at once", async () => {
    const dee = someone("dee");
    const { at, publisher, token } = await started(dee);

    const results = await Promise.all([
      at(now).confirmEmailChange(token),
      at(now).confirmEmailChange(token),
    ]);

    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(publisher.published).toHaveLength(1);
  });

  it.each([
    ["cancelled", "dot", ({ at }: Started) => at(now).cancelEmailChange()],
    [
      "replaced by a newer change",
      "dax",
      ({ at, novu, user }: Started) =>
        start(at(now), novu, `${user.name}.newer@example.com`),
    ],
  ] as const)(
    "finishes a confirmation Auth0 is already changing before the change is %s, so Auth0 never changes without Email changed",
    async (_, name, interrupt) => {
      const begun = await started(someone(name));
      const { settings, auth0, publisher, token, id } = begun;
      const slowAuth0 = auth0.holdNext("PATCH");

      const confirming = settings.confirmEmailChange(token);
      await slowAuth0.reached;
      const interrupting = interrupt(begun);
      // Long enough for the interruption to land, if nothing makes it wait.
      await Promise.race([
        interrupting,
        new Promise((resolve) => setTimeout(resolve, 200)),
      ]);
      slowAuth0.release();

      expect(await confirming).toEqual({
        ok: true,
        value: {
          from: `${name}@example.com`,
          to: `${name}.new@example.com`,
        },
      });
      await interrupting;
      expect(auth0.users[0].email).toBe(`${name}.new@example.com`);
      expect(publisher.published.map(({ detail }) => detail.id)).toEqual([id]);
    },
  );

  it("works for 24 hours", async () => {
    const eve = someone("eve");
    const { at, token } = await started(eve);

    expect(
      await at(new Date(expiry.getTime() - 1000)).emailChangeToConfirm(token),
    ).toMatchObject({ ok: true });
    expect(await at(expiry).emailChangeToConfirm(token)).toEqual({
      ok: false,
      failure: "expired",
    });
  });

  it.each([
    [
      "expired",
      "flo",
      "expired",
      ({ at, token }: Started) => ({ token, settings: at(expiry) }),
    ],
    [
      "replaced by a newer change",
      "fay2",
      "replaced",
      async ({ at, novu, token, user }: Started) => {
        await start(at(now), novu, `${user.name}.newer@example.com`);
        return { token, settings: at(now) };
      },
    ],
    [
      "cancelled",
      "fen",
      "cancelled",
      async ({ settings, token }: Started) => {
        await settings.cancelEmailChange();
        return { token, settings };
      },
    ],
    [
      "unknown",
      "fox",
      "unknown",
      ({ settings }: Started) => ({ token: "A".repeat(43), settings }),
    ],
    [
      "another User's",
      "fry",
      "notYours",
      ({ at, token }: Started) => ({
        token,
        settings: at(now, { user: someone("grace") }),
      }),
    ],
  ] as const)(
    "says a link that's %s is so, changing nothing",
    async (_, name, failure, arrange) => {
      const begun = await started(someone(name));
      const { token, settings } = await arrange(begun);

      expect(await settings.emailChangeToConfirm(token)).toEqual({
        ok: false,
        failure,
      });
      expect(await settings.confirmEmailChange(token)).toEqual({
        ok: false,
        failure,
      });

      expect(patches(begun.auth0)).toEqual([]);
      expect(begun.auth0.users[0].email).toBe(`${name}@example.com`);
      expect(begun.publisher.published).toEqual([]);
    },
  );

  it("checks again that no other User has the new email, changing nothing if one does", async () => {
    const gil = someone("gil");
    const { settings, auth0, publisher, token } = await started(gil);
    // Someone else took the address after the link was sent.
    auth0.users.push({
      user_id: "auth0|taker",
      email: "gil.new@example.com",
      email_verified: true,
    });

    expect(await settings.confirmEmailChange(token)).toEqual({
      ok: false,
      failure: "inUse",
    });

    expect(patches(auth0)).toEqual([]);
    expect(auth0.users[0].email).toBe("gil@example.com");
    expect(publisher.published).toEqual([]);
  });

  it("commits on a retry after a failed commit, finding Auth0 already changed", async () => {
    const hugh = someone("hugh");
    const { settings, auth0, publisher, token, id } = await started(hugh);
    // Something already in the outbox with the change's id fails the commit.
    await db
      .insertInto("outbox")
      .values({ id, source: "test", detailType: "test", detail: "{}" })
      .execute();

    await expect(settings.confirmEmailChange(token)).rejects.toThrow();

    expect(auth0.users[0].email).toBe("hugh.new@example.com");
    expect(await settings.emailChangeToConfirm(token)).toMatchObject({
      ok: true,
    });
    expect(publisher.published).toEqual([]);

    await db.deleteFrom("outbox").where("id", "=", id).execute();
    expect(await settings.confirmEmailChange(token)).toEqual({
      ok: true,
      value: { from: "hugh@example.com", to: "hugh.new@example.com" },
    });
    expect(patches(auth0)).toHaveLength(1);
    expect(publisher.published.map(({ detail }) => detail.id)).toEqual([id]);
  });

  it("throws when Auth0 fails, leaving the change pending and announcing nothing", async () => {
    const ida = someone("ida");
    const { settings, auth0, publisher, token } = await started(ida);
    auth0.refuseNext(429, "PATCH");

    await expect(settings.confirmEmailChange(token)).rejects.toThrow(/429/);

    expect(await settings.emailChangeToConfirm(token)).toMatchObject({
      ok: true,
    });
    expect(publisher.published).toEqual([]);
  });

  it.each([
    [
      "during an Impersonation",
      "jay",
      { impersonating: true },
      "impersonating",
    ],
    [
      "on a stage that shares the dev tenant",
      "jem",
      { sharesDevTenant: true },
      "devTenant",
    ],
    [
      "on a stage without a Management API client",
      "jon",
      { management: undefined },
      "notSetUp",
    ],
  ] as const)(
    "refuses %s, changing nothing",
    async (_, name, deps, failure) => {
      const { at, auth0, publisher, token } = await started(someone(name));

      expect(await at(now, deps).confirmEmailChange(token)).toEqual({
        ok: false,
        failure,
      });

      expect(patches(auth0)).toEqual([]);
      expect(publisher.published).toEqual([]);
    },
  );
});
