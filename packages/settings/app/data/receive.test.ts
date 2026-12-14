import { testDb } from "@poc/db/testing";
import {
  type EmailChangeRefusedEvent,
  type EmailChangeRequestedEvent,
  emailChangeRefusedDetail,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types";
import { authenticationClient } from "../lib/authentication.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant, type TenantUser } from "../test/auth0";
import { receive, type ReceiveDeps } from "./receive.server";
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

/**
 * A User of the tenant's, verified, with an email of their own, who has
 * signed in.
 */
function tenantUser(name: string, email = `${name}@example.com`): TenantUser {
  return {
    user_id: `auth0|${name}`,
    email,
    name,
    email_verified: true,
    logins_count: 3,
    last_login: "2026-12-01T09:00:00.000Z",
  };
}

/**
 * A tenant holding `users` and grace, Novu, the Bus, and `receive`'s deps
 * on them, on a stage that offers the Email change to every User, to none
 * (`offered: false`) or to those `offered` says.
 */
function receiving(
  users: TenantUser[],
  { offered = true }: { offered?: boolean | ((email: string) => boolean) } = {},
) {
  const novu = fakeNovu({ apiUrl, secretKey });
  fakeAuth0Tenant({
    domain,
    users: [...users, tenantUser("grace")],
  });
  const publisher = memoryPublisher<EmailChangeRefusedEvent>();
  const deps: ReceiveDeps = {
    db,
    management: managementClient({
      domain,
      clientId: "settings-management",
      clientSecret: "secret",
    }),
    novu: { apiUrl, secretKey },
    shellUrl,
    now: () => now,
    publisher,
    emailChangeOffered: typeof offered === "function" ? offered : () => offered,
  };
  return { novu, publisher, deps };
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

  let refusals = 0;
  it.each([
    [
      "a new email another User has",
      "inUse",
      [tenantUser("zed")],
      "zed@example.com",
      "grace@example.com",
    ],
    [
      "a malformed new email",
      "malformed",
      [tenantUser("zed")],
      "zed@example.com",
      "zed@",
    ],
    [
      "an old email no User has",
      "noUser",
      [],
      "nobody@example.com",
      "new@example.com",
    ],
    [
      "an old email more than one User has",
      "ambiguous",
      [tenantUser("zed"), tenantUser("zed2", "zed@example.com")],
      "zed@example.com",
      "zed.new@example.com",
    ],
    [
      "a User who has never signed in",
      "neverSignedIn",
      [{ ...tenantUser("zed"), logins_count: 0, last_login: undefined }],
      "zed@example.com",
      "zed.new@example.com",
    ],
    [
      "a User Auth0 keeps no sign-ins for",
      "neverSignedIn",
      [
        {
          user_id: "auth0|zed",
          email: "zed@example.com",
          email_verified: false,
        },
      ],
      "zed@example.com",
      "zed.new@example.com",
    ],
  ] as const)(
    "refuses a request for %s, announcing Email change refused to whoever asked, and starting nothing",
    async (_, reason, users, oldEmail, newEmail) => {
      const { novu, publisher, deps } = receiving([...users]);
      // Each request its own, as a refused one is never refused again.
      const id = `01KH00000000000000000000F${refusals++}`;

      await receive(deps, requested(id, oldEmail, newEmail));

      expect(publisher.published).toEqual([
        {
          source: "poc.settings",
          detailType: "Email change refused",
          detail: {
            id,
            record: { kind: "account", id: "01KH00000000000000000000A1" },
            oldEmail,
            newEmail,
            by: alice,
            reason,
          },
        },
      ]);
      expect(
        emailChangeRefusedDetail.safeParse(publisher.published[0].detail)
          .success,
      ).toBe(true);
      expect(novu.triggers).toEqual([]);
      expect(await pendingOf("auth0|zed", "zed@example.com")).toBeUndefined();
    },
  );

  it("starts the change for a User who has signed in, though Auth0 keeps no count", async () => {
    const { publisher, deps } = receiving([
      { ...tenantUser("ada"), logins_count: undefined },
    ]);

    await receive(
      deps,
      requested(
        "01KH00000000000000000000R7",
        "ada@example.com",
        "ada.new@example.com",
      ),
    );

    expect(publisher.published).toEqual([]);
    expect((await pendingOf("auth0|ada", "ada@example.com"))?.newEmail).toBe(
      "ada.new@example.com",
    );
  });

  it("announces a refusal once when the same Event is delivered while it waits in the outbox", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { novu, deps } = receiving([]);
    const event = requested(
      "01KH00000000000000000000R8",
      "nobody@example.com",
      "new@example.com",
    );
    // The Bus is down: the refusal waits in the outbox for the sweep.
    await receive(
      { ...deps!, publisher: memoryPublisher({ throws: new Error("down") }) },
      event,
    );
    const publisher = memoryPublisher<EmailChangeRefusedEvent>();

    await receive({ ...deps!, publisher }, event);

    expect(publisher.published.map(({ detail }) => detail.id)).toEqual([
      "01KH00000000000000000000R8",
    ]);
    expect(novu.triggers).toEqual([]);
    expect(log).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "Dropped Email change requested 01KH00000000000000000000R8: it was refused already",
    );
  });

  it("starts nothing and refuses no more when a refused request comes again after its refusal was published", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const event = requested(
      "01KH00000000000000000000R9",
      "cy@example.com",
      "cy.new@example.com",
    );
    const before = receiving([]);
    await receive(before.deps, event);
    expect(before.publisher.published).toHaveLength(1);
    // Since the refusal was published, a User with the old email has come.
    const { novu, publisher, deps } = receiving([tenantUser("cy")]);

    await receive(deps, event);

    expect(publisher.published).toEqual([]);
    expect(novu.triggers).toEqual([]);
    expect(await pendingOf("auth0|cy", "cy@example.com")).toBeUndefined();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("01KH00000000000000000000R9"),
    );
  });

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

  it("starts a change for a User the stage offers it to, by their old email, and drops one for any other, refusing neither", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { novu, publisher, deps } = receiving(
      [tenantUser("kai"), tenantUser("lou")],
      { offered: (email) => email === "kai@example.com" },
    );

    await receive(
      deps,
      requested(
        "01KH00000000000000000000RA",
        "kai@example.com",
        "kai.new@example.com",
      ),
    );
    await receive(
      deps,
      requested(
        "01KH00000000000000000000RB",
        "lou@example.com",
        "lou.new@example.com",
      ),
    );

    expect((await pendingOf("auth0|kai", "kai@example.com"))?.newEmail).toBe(
      "kai.new@example.com",
    );
    expect(await pendingOf("auth0|lou", "lou@example.com")).toBeUndefined();
    expect(novu.triggers).toMatchObject([
      { to: { email: "kai.new@example.com" } },
      { to: { email: "kai@example.com" } },
    ]);
    expect(publisher.published).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("01KH00000000000000000000RB"),
    );
  });

  it("logs and drops a request where Settings lacks what starting one needs", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { novu } = receiving([tenantUser("bea")]);

    await receive(
      undefined,
      requested(
        "01KH00000000000000000000RC",
        "bea@example.com",
        "bea.new@example.com",
      ),
    );

    expect(novu.triggers).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("01KH00000000000000000000RC"),
    );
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
