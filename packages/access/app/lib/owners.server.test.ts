// @vitest-environment node
import { databaseConnection } from "@poc/auth/core/connection";
import { describe, expect, it, vi } from "vitest";

import { fakeAuth0Tenant } from "../../testing/auth0";
import { ownersHandler } from "./owners.server";

const link = {
  domain: "tenant.example",
  clientId: "access-management",
  clientSecret: "secret",
};

const by = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

/** What EventBridge hands `AccessSubscriber`, around an Event's detail. */
function envelope<Detail>(
  detailType: string,
  source: string,
  id: string,
  detail: Detail,
) {
  return {
    version: "0",
    id,
    "detail-type": detailType,
    source,
    account: "123456789012",
    time: "2026-12-05T10:00:01Z",
    region: "eu-west-2",
    resources: [],
    detail,
  };
}

/** What EventBridge hands `AccessSubscriber`, around a Worker Event. */
function workerEvent(
  change: "added" | "changed" | "archived" | "restored" | "announced",
  worker: { name?: string; email?: string; version?: number } = {},
) {
  return envelope(
    `Worker ${change}`,
    "poc.worker",
    "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
    {
      id: "01KH0000000000000000000EW1",
      by,
      worker: {
        id: "01KH00000000000000000000W1",
        name: worker.name ?? "Mia Novak",
        role: "Painter",
        location: "York",
        status: "Active",
        email: worker.email ?? "mianovak@recipher.co.uk",
        country: "GB",
        startDate: "2026-02-02",
        accountId: null,
        archived: change === "archived",
        version: worker.version ?? 1,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  );
}

/** What EventBridge hands `AccessSubscriber`, around an Account Event. */
function accountEvent(
  change: "added" | "changed" | "archived" | "restored" | "announced",
  account: {
    ownerEmail?: string | null;
    version?: number;
    members?: { email: string; roles: string[] }[];
  } = {},
) {
  return envelope(
    `Account ${change}`,
    "poc.account",
    "0f0c8a64-2b0e-4c55-9d6c-7e8e3f1d2a90",
    {
      id: "01KH0000000000000000000EA1",
      by,
      account: {
        id: "01KH00000000000000000000A1",
        name: "Northwind",
        ownerEmail: "mianovak@recipher.co.uk",
        country: "GB",
        plan: "Pro",
        status: "Active",
        customerSince: "2025-01-01",
        seats: 12,
        archived: change === "archived",
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
        ...account,
        version: account.version ?? 1,
      },
    },
  );
}

/** What EventBridge hands `AccessSubscriber`, around an Operations team Event. */
function operationsTeamEvent(
  change: "added" | "changed" | "archived" | "restored" | "announced",
  members?: { email: string }[],
) {
  return envelope(
    `Operations team ${change}`,
    "poc.entities",
    "5b1d6f7e-90b3-4f0e-8a55-1c7d2e9f4b10",
    {
      id: "01KH0000000000000000000ET1",
      by,
      operationsTeam: {
        id: "01KH00000000000000000000T1",
        name: "UK Operations",
        country: "GB",
        region: null,
        ...(members ? { members } : {}),
        archived: change === "archived",
        version: 2,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  );
}

/** What EventBridge hands `AccessSubscriber`, around a Payroll provider Event. */
function payrollProviderEvent(
  change: "added" | "changed" | "archived" | "restored" | "announced",
  members?: { email: string; endsOn: string }[],
) {
  return envelope(
    `Payroll provider ${change}`,
    "poc.entities",
    "c2a4e8d0-3f6b-4a19-b7c8-6d5e4f3a2b1c",
    {
      id: "01KH0000000000000000000EP1",
      by,
      payrollProvider: {
        id: "01KH00000000000000000000P1",
        name: "Payday Partners",
        kind: "External",
        country: "GB",
        region: null,
        ...(members ? { members } : {}),
        archived: change === "archived",
        version: 2,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  );
}

/** An Account Event from Account one deploy behind, with no `ownerEmail`. */
function accountEventWithoutOwnerEmail(change: "added" | "changed") {
  const event = accountEvent(change);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { ownerEmail, ...account } = event.detail.account;
  return { ...event, detail: { ...event.detail, account } };
}

/** `AccessSubscriber`'s handler, on the dev tenant. */
const onDevTenant = () =>
  ownersHandler({
    management: () => link,
    tenant: () => ({ kind: "dev", defaultPassword: "Default-Passw0rd!" }),
  });

/** An existing User, as an Administrator might be. */
const existing = {
  user_id: "auth0|mia",
  email: "mianovak@recipher.co.uk",
  name: "Mia (Administrator)",
  email_verified: false,
  password: "her-own-password",
  connection: databaseConnection,
  blocked: true,
};

describe("AccessSubscriber, on the dev tenant", () => {
  it("makes a new Worker a verified User with their name and the default password, and sends no email", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onDevTenant()(workerEvent("added"));

    expect(tenant.users).toEqual([
      {
        user_id: expect.any(String),
        connection: databaseConnection,
        email: "mianovak@recipher.co.uk",
        name: "Mia Novak",
        password: "Default-Passw0rd!",
        email_verified: true,
        verify_email: false,
      },
    ]);
    expect(tenant.passwordEmails).toEqual([]);
  });

  it("leaves an existing User exactly as they were", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onDevTenant()(workerEvent("added"));

    expect(tenant.users).toEqual([existing]);
  });

  it("makes a Worker's new email a User when it changes, leaving the old one's", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onDevTenant()(
      workerEvent("changed", { email: "mia@recipher.co.uk", version: 2 }),
    );

    expect(tenant.users.map(({ email, name }) => ({ email, name }))).toEqual([
      { email: "mianovak@recipher.co.uk", name: "Mia (Administrator)" },
      { email: "mia@recipher.co.uk", name: "Mia Novak" },
    ]);
  });

  it.each(["archived", "restored"] as const)(
    "does nothing when a Worker is %s",
    async (change) => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(workerEvent(change, { version: 2 }));

      expect(tenant.requests).toEqual([]);
    },
  );

  it("makes one User from a duplicate or stale Event", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const handler = onDevTenant();

    await handler(workerEvent("changed", { version: 2 }));
    await handler(workerEvent("changed", { version: 2 }));
    await handler(workerEvent("added", { name: "Mia N", version: 1 }));

    expect(tenant.users.map(({ email, name }) => ({ email, name }))).toEqual([
      { email: "mianovak@recipher.co.uk", name: "Mia Novak" },
    ]);
  });

  it("succeeds when another Event creates the User first (a 409)", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    tenant.creating = () => tenant.users.push(existing);

    await onDevTenant()(workerEvent("added"));

    expect(tenant.users).toEqual([existing]);
  });

  it("throws when Auth0 rate-limits it (a 429), so the Event is retried", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    tenant.refuseNext(429);

    await expect(onDevTenant()(workerEvent("added"))).rejects.toMatchObject({
      status: 429,
    });
    expect(tenant.users).toEqual([]);
  });

  it("throws when Auth0 refuses the create, so the Event is retried", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    tenant.refuseNext(429, "POST");

    await expect(onDevTenant()(workerEvent("added"))).rejects.toMatchObject({
      status: 429,
    });
    expect(tenant.users).toEqual([]);
  });

  it("acknowledges an Event with a detail-type it doesn't know", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await onDevTenant()({
      ...workerEvent("added"),
      "detail-type": "Worker promoted",
    });

    expect(tenant.requests).toEqual([]);
  });

  it("makes no User when a Worker is announced, which only refills Copies", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onDevTenant()(
      workerEvent("announced", { email: "eva@recipher.co.uk", version: 4 }),
    );

    expect(tenant.requests).toEqual([]);
  });

  it("throws for a Worker Event whose detail doesn't validate", async () => {
    fakeAuth0Tenant({ domain: link.domain });
    const event = workerEvent("added");

    await expect(
      onDevTenant()({ ...event, detail: { ...event.detail, worker: {} } }),
    ).rejects.toThrow();
  });
});

describe("AccessSubscriber, for Accounts on the dev tenant", () => {
  it("makes a new Account's Owner a verified User with no name and the default password", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onDevTenant()(accountEvent("added"));

    expect(tenant.users).toEqual([
      {
        user_id: expect.any(String),
        connection: databaseConnection,
        email: "mianovak@recipher.co.uk",
        password: "Default-Passw0rd!",
        email_verified: true,
        verify_email: false,
      },
    ]);
  });

  it("leaves an existing User, such as a Worker's, exactly as they were", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onDevTenant()(accountEvent("added"));

    expect(tenant.users).toEqual([existing]);
  });

  it("makes an Account's new Owner a User when it changes, leaving the old one's", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onDevTenant()(
      accountEvent("changed", { ownerEmail: "zoe@recipher.co.uk", version: 2 }),
    );

    expect(tenant.users.map(({ email, name }) => ({ email, name }))).toEqual([
      { email: "mianovak@recipher.co.uk", name: "Mia (Administrator)" },
      { email: "zoe@recipher.co.uk", name: undefined },
    ]);
  });

  it("makes one User of a Worker who owns several Accounts", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const handler = onDevTenant();

    await handler(workerEvent("added"));
    await handler(accountEvent("added"));
    await handler({
      ...accountEvent("added"),
      detail: {
        ...accountEvent("added").detail,
        id: "01KH0000000000000000000EA2",
        account: {
          ...accountEvent("added").detail.account,
          id: "01KH00000000000000000000A2",
          name: "Contoso",
        },
      },
    });

    expect(tenant.users.map(({ email, name }) => ({ email, name }))).toEqual([
      { email: "mianovak@recipher.co.uk", name: "Mia Novak" },
    ]);
  });

  it.each(["added", "changed"] as const)(
    "makes each Account member a verified User with no name and the default password, when an Account is %s",
    async (change) => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(
        accountEvent(change, {
          members: [
            { email: "pam@recipher.co.uk", roles: ["payroll_manager"] },
            {
              email: "wes@recipher.co.uk",
              roles: ["payroll_manager", "workforce_manager"],
            },
          ],
        }),
      );

      expect(tenant.users).toEqual(
        [
          "mianovak@recipher.co.uk",
          "pam@recipher.co.uk",
          "wes@recipher.co.uk",
        ].map((email) => ({
          user_id: expect.any(String),
          connection: databaseConnection,
          email,
          password: "Default-Passw0rd!",
          email_verified: true,
          verify_email: false,
        })),
      );
    },
  );

  it("leaves an existing User who becomes an Account member exactly as they were", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onDevTenant()(
      accountEvent("changed", {
        ownerEmail: "zoe@recipher.co.uk",
        members: [
          { email: "mianovak@recipher.co.uk", roles: ["workforce_manager"] },
        ],
        version: 2,
      }),
    );

    expect(tenant.users.map(({ email, name }) => ({ email, name }))).toEqual([
      { email: "mianovak@recipher.co.uk", name: "Mia (Administrator)" },
      { email: "zoe@recipher.co.uk", name: undefined },
    ]);
    expect(tenant.users[0]).toEqual(existing);
  });

  it("makes no User for someone who was a member only before the change", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const event = accountEvent("changed", { members: [], version: 2 });

    await onDevTenant()({
      ...event,
      detail: {
        ...event.detail,
        before: {
          members: [
            { email: "pam@recipher.co.uk", roles: ["payroll_manager"] },
          ],
        },
      },
    });

    expect(tenant.users.map(({ email }) => email)).toEqual([
      "mianovak@recipher.co.uk",
    ]);
  });

  it.each(["archived", "restored", "announced"] as const)(
    "makes no member a User when an Account is %s",
    async (change) => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(
        accountEvent(change, {
          members: [
            { email: "pam@recipher.co.uk", roles: ["payroll_manager"] },
          ],
          version: 2,
        }),
      );

      expect(tenant.requests).toEqual([]);
    },
  );

  it.each(["added", "changed"] as const)(
    "does nothing for an Account %s with no Owner email, from Account one deploy behind",
    async (change) => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(accountEventWithoutOwnerEmail(change));

      expect(tenant.requests).toEqual([]);
    },
  );

  it("does nothing for an Account whose Owner email is null", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onDevTenant()(accountEvent("changed", { ownerEmail: null }));

    expect(tenant.requests).toEqual([]);
  });

  it.each(["archived", "restored", "announced"] as const)(
    "does nothing when an Account is %s",
    async (change) => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(accountEvent(change, { version: 2 }));

      expect(tenant.requests).toEqual([]);
    },
  );
});

const pam = { email: "pam@recipher.co.uk" };
const quinn = { email: "quinn@payday.example", endsOn: "2027-06-28" };

/** Each kind of record Entities keeps members of, its Event with `them`. */
const memberedEvents = [
  ["Operations team", operationsTeamEvent, pam],
  ["Payroll provider", payrollProviderEvent, quinn],
] as const;

describe.each(memberedEvents)(
  "AccessSubscriber, for the members of an Entities %s",
  (_, event, member) => {
    /** The Event, its members `members`, typed for either kind. */
    const withMembers = event as (
      change: Parameters<typeof event>[0],
      members?: { email: string }[],
    ) => ReturnType<typeof event>;

    it.each(["added", "changed"] as const)(
      "makes each a User, unnamed, when it's %s",
      async (change) => {
        const tenant = fakeAuth0Tenant({ domain: link.domain });

        await onDevTenant()(withMembers(change, [member]));

        expect(tenant.users).toEqual([
          {
            user_id: expect.any(String),
            connection: databaseConnection,
            email: member.email,
            password: "Default-Passw0rd!",
            email_verified: true,
            verify_email: false,
          },
        ]);
      },
    );

    it("emails a new one once on qa, to set a password, however often it's replayed", async () => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });
      const handler = onQa();

      await handler(withMembers("changed", [member]));
      const users = structuredClone(tenant.users);
      await handler(withMembers("changed", [member]));

      expect(tenant.users).toEqual(users);
      expect(tenant.users).toHaveLength(1);
      expect(tenant.passwordEmails).toEqual([
        {
          client_id: "access",
          email: member.email,
          connection: databaseConnection,
        },
      ]);
    });

    it("leaves an existing User exactly as they were, and sends no email", async () => {
      const user = { ...existing, email: member.email };
      const tenant = fakeAuth0Tenant({ domain: link.domain, users: [user] });

      await onQa()(withMembers("changed", [member]));

      expect(tenant.users).toEqual([user]);
      expect(tenant.passwordEmails).toEqual([]);
    });

    it("makes no User for someone who was a member only before the change", async () => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });
      const removed = withMembers("changed", []);

      await onDevTenant()({
        ...removed,
        detail: { ...removed.detail, before: { members: [member] } },
      });

      expect(tenant.requests).toEqual([]);
    });

    it("does nothing for an Event from before it had members", async () => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(withMembers("changed"));

      expect(tenant.requests).toEqual([]);
    });

    it.each(["archived", "restored", "announced"] as const)(
      "makes nobody a User when it's %s",
      async (change) => {
        const tenant = fakeAuth0Tenant({ domain: link.domain });

        await onDevTenant()(withMembers(change, [member]));

        expect(tenant.requests).toEqual([]);
      },
    );
  },
);

/** `AccessSubscriber`'s handler, on `qa`. */
const onQa = () =>
  ownersHandler({
    management: () => link,
    tenant: () => ({ kind: "qa", clientId: "access" }),
  });

describe("AccessSubscriber, on qa", () => {
  it("makes a new Worker an unverified User with a random password, and emails them once to set their own", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onQa()(workerEvent("added"));

    expect(tenant.users).toEqual([
      {
        user_id: expect.any(String),
        connection: databaseConnection,
        email: "mianovak@recipher.co.uk",
        name: "Mia Novak",
        password: expect.stringMatching(/^.{32,}$/),
        email_verified: false,
        verify_email: false,
        app_metadata: {},
      },
    ]);
    expect(tenant.passwordEmails).toEqual([
      {
        client_id: "access",
        email: "mianovak@recipher.co.uk",
        connection: databaseConnection,
      },
    ]);
  });

  it("emails a new Account's Owner too", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onQa()(accountEvent("added"));

    expect(tenant.users).toEqual([
      expect.objectContaining({
        email: "mianovak@recipher.co.uk",
        email_verified: false,
      }),
    ]);
    expect(tenant.passwordEmails).toEqual([
      expect.objectContaining({ email: "mianovak@recipher.co.uk" }),
    ]);
  });

  it("emails each new Account member too, and an existing member no email", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onQa()(
      accountEvent("added", {
        ownerEmail: "zoe@recipher.co.uk",
        members: [
          { email: "pam@recipher.co.uk", roles: ["payroll_manager"] },
          { email: "mianovak@recipher.co.uk", roles: ["workforce_manager"] },
        ],
      }),
    );

    expect(tenant.passwordEmails.map(({ email }) => email)).toEqual([
      "zoe@recipher.co.uk",
      "pam@recipher.co.uk",
    ]);
    expect(tenant.users).toContainEqual(
      expect.objectContaining({
        email: "pam@recipher.co.uk",
        email_verified: false,
      }),
    );
  });

  it("leaves an existing User exactly as they were, and sends no email", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, users: [existing] });

    await onQa()(workerEvent("added"));

    expect(tenant.users).toEqual([existing]);
    expect(tenant.passwordEmails).toEqual([]);
  });

  it("emails a new Owner once, however many Events name them", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const handler = onQa();

    await handler(workerEvent("added"));
    await handler(workerEvent("added"));
    await handler(workerEvent("changed", { version: 2 }));

    expect(tenant.users).toHaveLength(1);
    expect(tenant.passwordEmails).toHaveLength(1);
  });

  it("sends no email when another Event creates the User first (a 409)", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    tenant.creating = () => tenant.users.push(existing);

    await onQa()(workerEvent("added"));

    expect(tenant.passwordEmails).toEqual([]);
  });

  it("throws when Auth0 refuses the email, so the Event is retried", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    tenant.refuseNext(429, "POST", "/dbconnections/change_password");

    await expect(onQa()(workerEvent("added"))).rejects.toMatchObject({
      status: 429,
    });
    expect(tenant.passwordEmails).toEqual([]);
  });

  it("emails a new Owner once when the Event is retried after their email failed", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    tenant.refuseNext(429, "POST", "/dbconnections/change_password");
    const handler = onQa();

    await expect(handler(workerEvent("added"))).rejects.toMatchObject({
      status: 429,
    });
    await handler(workerEvent("added"));
    await handler(workerEvent("added"));

    expect(tenant.users).toHaveLength(1);
    expect(tenant.passwordEmails).toEqual([
      expect.objectContaining({ email: "mianovak@recipher.co.uk" }),
    ]);
  });
});
