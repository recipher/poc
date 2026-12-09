import { testDb } from "@poc/db/testing";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types";
import { authenticationClient } from "../lib/authentication.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant } from "../test/auth0";
import {
  type EmailChangeUser,
  startEmailChangeFor,
} from "./email-change.server";
import { createSettingsData } from "./settings.server";

const db = await testDb<DB>();

const domain = "tenant.auth0.test";
const apiUrl = "http://novu.test";
const secretKey = "sk_test";
const shellUrl = "https://platform.example";

/** 10:00 on the day. */
const now = new Date(Date.UTC(2026, 11, 8, 10, 0, 0));

/**
 * A User of their own for each test, since the file's tests share its
 * database. Only their Auth0 `user_id` and email: whoever starts the change
 * needn't be them.
 */
function someone(name: string): EmailChangeUser {
  return { id: `auth0|${name}`, email: `${name}@example.com` };
}

/**
 * A tenant holding `user` and grace (`grace@example.com`), Novu, and the
 * deps an Email change is started with, on that tenant and Novu, at `now`.
 */
function starting(user: EmailChangeUser) {
  const novu = fakeNovu({ apiUrl, secretKey });
  fakeAuth0Tenant({
    domain,
    users: [
      { user_id: user.id, email: user.email, name: user.id },
      { user_id: "auth0|grace", email: "grace@example.com", name: "Grace" },
    ].map((u) => ({ ...u, email_verified: true })),
  });
  const deps = {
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
  return { novu, deps };
}

/** What `user`'s own Settings shows of them. */
function settingsOf(user: EmailChangeUser) {
  return createSettingsData({
    user: { ...user, name: user.id },
    db,
    authentication: authenticationClient({ domain, clientId: "settings" }),
    now: () => now,
    sharesDevTenant: false,
    sendsEmail: true,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("starting an Email change for a given User", () => {
  it("keeps it pending for 24 hours, which the User's own Settings then shows", async () => {
    const kim = someone("kim");
    const { deps } = starting(kim);

    expect(
      await startEmailChangeFor(deps, kim, "Kim.New@Example.com "),
    ).toEqual({
      ok: true,
      value: {
        newEmail: "kim.new@example.com",
        expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
      },
    });
    expect((await settingsOf(kim).me()).emailChange).toEqual({
      newEmail: "kim.new@example.com",
      expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
    });
  });

  it("emails the new address the confirmation page's Shell URL, by the critical workflow", async () => {
    const lou = someone("lou");
    const { novu, deps } = starting(lou);

    await startEmailChangeFor(deps, lou, "lou.new@example.com");

    expect(novu.triggers).toEqual([
      {
        name: "email-change-confirmation",
        to: {
          subscriberId: "lou.new@example.com",
          email: "lou.new@example.com",
        },
        transactionId: expect.any(String),
        payload: {
          link: expect.any(String),
          expiresAt: "9 Dec 2026, 10:00 UTC",
        },
      },
    ]);
    const link = new URL((novu.triggers[0].payload as { link: string }).link);
    expect(link.origin + link.pathname).toBe(
      `${shellUrl}/settings/info/confirm-email`,
    );
  });

  it("replaces a pending change the User started themselves, so only the latest link works", async () => {
    const mo = someone("mo");
    const { deps } = starting(mo);
    await startEmailChangeFor(deps, mo, "mo.one@example.com");

    await startEmailChangeFor(deps, mo, "mo.two@example.com");

    expect((await settingsOf(mo).me()).emailChange?.newEmail).toBe(
      "mo.two@example.com",
    );
  });

  it("leaves other Users' pending changes be", async () => {
    const nia = someone("nia");
    const oz = someone("oz");
    const { deps } = starting(nia);
    await startEmailChangeFor(deps, oz, "oz.new@example.com");

    await startEmailChangeFor(deps, nia, "nia.new@example.com");

    expect((await settingsOf(oz).me()).emailChange?.newEmail).toBe(
      "oz.new@example.com",
    );
  });

  it.each([
    ["a malformed email", "pip@example", "malformed"],
    ["the User's own email", " PIP@example.com", "own"],
    ["an email another User has", "Grace@example.com", "inUse"],
  ] as const)(
    "refuses %s, keeping and sending nothing",
    async (_, newEmail, failure) => {
      const pip = someone("pip");
      const { novu, deps } = starting(pip);

      expect(await startEmailChangeFor(deps, pip, newEmail)).toEqual({
        ok: false,
        failure,
      });

      expect((await settingsOf(pip).me()).emailChange).toBeUndefined();
      expect(novu.triggers).toEqual([]);
    },
  );
});

describe("starting an Email change someone else asked for (ADR 0042)", () => {
  const alice = {
    id: "auth0|alice",
    name: "Alice Martin",
    email: "alice@example.com",
  };

  it("keeps it pending with who asked, which the User's own Settings then shows", async () => {
    const quinn = someone("quinn");
    const { deps } = starting(quinn);

    await startEmailChangeFor(deps, quinn, "quinn.new@example.com", {
      askedBy: alice,
    });

    expect((await settingsOf(quinn).me()).emailChange).toEqual({
      newEmail: "quinn.new@example.com",
      expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
      askedBy: alice,
    });
  });

  it("names the asker in the link to the new address, and tells the old one who asked", async () => {
    const rae = someone("rae");
    const { novu, deps } = starting(rae);

    await startEmailChangeFor(deps, rae, "rae.new@example.com", {
      askedBy: alice,
    });

    expect(novu.triggers).toEqual([
      {
        name: "email-change-confirmation",
        to: {
          subscriberId: "rae.new@example.com",
          email: "rae.new@example.com",
        },
        transactionId: expect.any(String),
        payload: {
          link: expect.any(String),
          expiresAt: "9 Dec 2026, 10:00 UTC",
          askedBy: "Alice Martin",
        },
      },
      {
        name: "email-change-started",
        to: { subscriberId: "rae@example.com", email: "rae@example.com" },
        transactionId: expect.any(String),
        payload: {
          askedBy: "Alice Martin",
          newEmail: "rae.new@example.com",
          expiresAt: "9 Dec 2026, 10:00 UTC",
        },
      },
    ]);
  });

  it("names an asker without a name by their email", async () => {
    const sid = someone("sid");
    const { novu, deps } = starting(sid);

    await startEmailChangeFor(deps, sid, "sid.new@example.com", {
      askedBy: { ...alice, name: "" },
    });

    expect(novu.triggers).toMatchObject([
      { payload: { askedBy: "alice@example.com" } },
      { payload: { askedBy: "alice@example.com" } },
    ]);
  });

  it("replaces a pending change the User started themselves", async () => {
    const tam = someone("tam");
    const { deps } = starting(tam);
    await startEmailChangeFor(deps, tam, "tam.one@example.com");

    await startEmailChangeFor(deps, tam, "tam.two@example.com", {
      askedBy: alice,
    });

    expect((await settingsOf(tam).me()).emailChange).toMatchObject({
      newEmail: "tam.two@example.com",
      askedBy: alice,
    });
  });

  it("doesn't show the User as having asked for their own", async () => {
    const uma = someone("uma");
    const { deps } = starting(uma);

    await startEmailChangeFor(deps, uma, "uma.new@example.com", {
      askedBy: { id: uma.id, name: "Uma", email: uma.email },
    });

    expect((await settingsOf(uma).me()).emailChange).toEqual({
      newEmail: "uma.new@example.com",
      expiresAt: new Date(Date.UTC(2026, 11, 9, 10, 0, 0)),
    });
  });

  it("keeps it under the id it's given, and refuses to start that one again", async () => {
    const vic = someone("vic");
    const { novu, deps } = starting(vic);
    const id = "01KH00000000000000000000R7";
    await startEmailChangeFor(deps, vic, "vic.new@example.com", {
      id,
      askedBy: alice,
    });

    await expect(
      startEmailChangeFor(deps, vic, "vic.other@example.com", {
        id,
        askedBy: alice,
      }),
    ).rejects.toThrow();

    expect((await settingsOf(vic).me()).emailChange?.newEmail).toBe(
      "vic.new@example.com",
    );
    expect(novu.triggers).toHaveLength(2);
  });
});
