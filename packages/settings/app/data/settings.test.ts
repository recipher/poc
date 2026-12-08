import { afterEach, describe, expect, it, vi } from "vitest";

import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant } from "../test/auth0";
import { createSettingsData } from "./settings.server";

const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: ["administrator"],
};

const domain = "tenant.test";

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
    const settings = createSettingsData({ user: ada });

    expect(await settings.me()).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
  });
});

describe("rename", () => {
  it("sets the User's name in Auth0", async () => {
    const { auth0, management } = tenant();
    const settings = createSettingsData({ user: ada, management });

    expect(await settings.rename("Augusta Ada King")).toEqual({ ok: true });

    expect(auth0.users[0].name).toBe("Augusta Ada King");
  });

  it.each([
    ["empty", ""],
    ["only spaces", " \t "],
  ])("refuses a name that's %s, leaving Auth0 untouched", async (_, name) => {
    const { auth0, management } = tenant();
    const settings = createSettingsData({ user: ada, management });

    expect(await settings.rename(name)).toEqual({
      ok: false,
      error: "Enter a name.",
    });

    expect(auth0.requests).toEqual([]);
    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("saves the name without the spaces around it", async () => {
    const { auth0, management } = tenant();
    const settings = createSettingsData({ user: ada, management });

    await settings.rename("  Augusta Ada King ");

    expect(auth0.users[0].name).toBe("Augusta Ada King");
  });

  it("refuses during an Impersonation, leaving the Impersonated User's name be", async () => {
    const { auth0, management } = tenant();
    const settings = createSettingsData({
      user: ada,
      impersonating: true,
      management,
    });

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      error: "You can't change the name of a User you're signed in as.",
    });

    expect(auth0.requests).toEqual([]);
    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("changes only the Auth0 User's name: nothing else, so no Worker record's", async () => {
    const { auth0, management } = tenant();
    const settings = createSettingsData({ user: ada, management });

    await settings.rename("Augusta Ada King");

    expect(auth0.requests).toEqual(["PATCH /api/v2/users/auth0|ada"]);
    expect(auth0.bodies).toEqual([{ name: "Augusta Ada King" }]);
  });

  it("says so when Auth0 refuses, leaving the name as it was", async () => {
    const { auth0, management } = tenant();
    auth0.refuseNext(429, "PATCH");
    const settings = createSettingsData({ user: ada, management });

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      error: "Something went wrong. Try again.",
    });

    expect(auth0.users[0].name).toBe("Ada Lovelace");
  });

  it("says it isn't set up on a stage without a Management API client", async () => {
    const settings = createSettingsData({ user: ada });

    expect(await settings.rename("Augusta Ada King")).toEqual({
      ok: false,
      error: "Changing your name isn't set up here.",
    });
  });
});
