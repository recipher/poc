import { testDb } from "@poc/db/testing";
import type { EmailChangeRequestedEvent } from "@poc/events";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types";
import { authenticationClient } from "../lib/authentication.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant, type TenantUser } from "../test/auth0";
import type { EmailChangeStartDeps } from "./email-change.server";
import { receive } from "./receive.server";
import { createSettingsData } from "./settings.server";

const db = await testDb<DB>();

const domain = "tenant.auth0.test";
const apiUrl = "http://novu.test";
const secretKey = "sk_test";
const shellUrl = "https://platform.example";

/** 10:00 on the day. */
const now = new Date(Date.UTC(2026, 11, 8, 10, 0, 0));

const alice = {
  id: "auth0|alice",
  name: "Alice Martin",
  email: "alice@example.com",
};

/** A User of the tenant's, verified, with an email of their own. */
function tenantUser(name: string, email = `${name}@example.com`): TenantUser {
  return { user_id: `auth0|${name}`, email, name, email_verified: true };
}

/**
 * A tenant holding `users` and grace, Novu, and `receive`'s deps on them,
 * on a stage that offers the Email change unless `offered` is false.
 */
function receiving(users: TenantUser[], { offered = true } = {}) {
  const novu = fakeNovu({ apiUrl, secretKey });
  fakeAuth0Tenant({
    domain,
    users: [...users, tenantUser("grace")],
  });
  const deps: EmailChangeStartDeps = {
    db,
    management: managementClient({
      domain,
      clientId: "settings-management",
      clientSecret: "secret",
    }),
    novu: { apiUrl, secretKey },
    shellUrl,
    now: () => now,
  };
  return { novu, deps: offered ? deps : undefined };
}

/**
 * Account's `Email change requested` (ADR 0042), from `oldEmail` to
 * `newEmail`, asked by alice, with its own id.
 */
function requested(
  id: string,
  oldEmail: string,
  newEmail: string,
): EmailChangeRequestedEvent {
  return {
    source: "poc.account",
    detailType: "Email change requested",
    detail: {
      id,
      record: { kind: "account", id: "01KH00000000000000000000A1" },
      oldEmail,
      newEmail,
      by: alice,
    },
  };
}

/** What the User with Auth0 `user_id` `id` sees in their own Settings. */
async function pendingOf(id: string, email: string) {
  const settings = createSettingsData({
    user: { id, email, name: id },
    db,
    authentication: authenticationClient({ domain, clientId: "settings" }),
    now: () => now,
    sharesDevTenant: false,
    sendsEmail: true,
  });
  return (await settings.me()).emailChange;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Settings receiving Email change requested", () => {
  it("starts an Email change for the User with the old email, on behalf of whoever asked", async () => {
    const { novu, deps } = receiving([tenantUser("wren")]);

    await receive(
      deps,
      requested(
        "01KH00000000000000000000R1",
        " Wren@Example.com",
        "wren.new@example.com",
      ),
    );

    expect(await pendingOf("auth0|wren", "wren@example.com")).toEqual({
      newEmail: "wren.new@example.com",
      expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
      askedBy: alice,
    });
    expect(novu.triggers).toMatchObject([
      {
        name: "email-change-confirmation",
        to: { email: "wren.new@example.com" },
        payload: { askedBy: "Alice Martin" },
      },
      {
        name: "email-change-started",
        to: { email: "wren@example.com" },
        payload: { askedBy: "Alice Martin" },
      },
    ]);
  });

  it("replaces a pending change the User started themselves", async () => {
    const { deps } = receiving([tenantUser("xan")]);
    await receive(
      deps,
      requested(
        "01KH00000000000000000000R2",
        "xan@example.com",
        "xan.one@example.com",
      ),
    );

    await receive(
      deps,
      requested(
        "01KH00000000000000000000R3",
        "xan@example.com",
        "xan.two@example.com",
      ),
    );

    expect((await pendingOf("auth0|xan", "xan@example.com"))?.newEmail).toBe(
      "xan.two@example.com",
    );
  });

  it("starts the change once when the same Event is delivered twice", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { novu, deps } = receiving([tenantUser("yan")]);
    const event = requested(
      "01KH00000000000000000000R4",
      "yan@example.com",
      "yan.new@example.com",
    );
    await receive(deps, event);

    await receive(deps, event);

    expect(novu.triggers).toHaveLength(2);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("01KH00000000000000000000R4"),
    );
  });

  it.each([
    [
      "a new email another User has",
      [tenantUser("zed")],
      "zed@example.com",
      "grace@example.com",
    ],
    ["a malformed new email", [tenantUser("zed")], "zed@example.com", "zed@"],
    ["an old email no User has", [], "nobody@example.com", "new@example.com"],
    [
      "an old email more than one User has",
      [tenantUser("zed"), tenantUser("zed2", "zed@example.com")],
      "zed@example.com",
      "zed.new@example.com",
    ],
  ])(
    "logs and drops a request for %s, starting nothing",
    async (_, users, oldEmail, newEmail) => {
      const log = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { novu, deps } = receiving(users);

      await expect(
        receive(
          deps,
          requested("01KH00000000000000000000R5", oldEmail, newEmail),
        ),
      ).resolves.toBeUndefined();

      expect(novu.triggers).toEqual([]);
      expect(await pendingOf("auth0|zed", "zed@example.com")).toBeUndefined();
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining("01KH00000000000000000000R5"),
      );
    },
  );

  it("logs and drops a request on a stage where the Email change is off", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { novu, deps } = receiving([tenantUser("abe")], { offered: false });

    await receive(
      deps,
      requested(
        "01KH00000000000000000000R6",
        "abe@example.com",
        "abe.new@example.com",
      ),
    );

    expect(novu.triggers).toEqual([]);
    expect(await pendingOf("auth0|abe", "abe@example.com")).toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it("acknowledges any other Event, starting nothing", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { novu, deps } = receiving([]);

    await receive(deps, {
      source: "poc.shell",
      detailType: "Session ended",
      detail: {
        id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
        sid: "sid-1",
        at: now.toISOString(),
      },
    });

    expect(novu.triggers).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Session ended"));
  });
});
