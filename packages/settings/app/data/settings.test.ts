import { databaseConnection } from "@poc/auth/core/connection";
import { testDb } from "@poc/db/testing";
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
