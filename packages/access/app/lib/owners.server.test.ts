// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeAuth0Tenant } from "../../testing/auth0";
import { ownersHandler } from "./owners.server";

const link = {
  domain: "tenant.example",
  clientId: "access-management",
  clientSecret: "secret",
};

const by = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

/** What EventBridge hands `AccessSubscriber`, around a Worker Event. */
function workerEvent(
  change: "added" | "changed" | "archived" | "restored",
  worker: { name?: string; email?: string; version?: number } = {},
) {
  return {
    version: "0",
    id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
    "detail-type": `Worker ${change}`,
    source: "poc.worker",
    account: "123456789012",
    time: "2026-12-05T10:00:01Z",
    region: "eu-west-2",
    resources: [],
    detail: {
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
  };
}

/** What EventBridge hands `AccessSubscriber`, around an Account Event. */
function accountEvent(
  change: "added" | "changed" | "archived" | "restored",
  account: { ownerEmail?: string | null; version?: number } = {},
) {
  return {
    version: "0",
    id: "0f0c8a64-2b0e-4c55-9d6c-7e8e3f1d2a90",
    "detail-type": `Account ${change}`,
    source: "poc.account",
    account: "123456789012",
    time: "2026-12-05T10:00:01Z",
    region: "eu-west-2",
    resources: [],
    detail: {
      id: "01KH0000000000000000000EA1",
      by,
      account: {
        id: "01KH00000000000000000000A1",
        name: "Northwind",
        owner: "",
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
  };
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
  connection: "Username-Password-Authentication",
  blocked: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AccessSubscriber, on the dev tenant", () => {
  it("makes a new Worker a verified User with their name and the default password", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await onDevTenant()(workerEvent("added"));

    expect(tenant.users).toEqual([
      {
        user_id: expect.any(String),
        connection: "Username-Password-Authentication",
        email: "mianovak@recipher.co.uk",
        name: "Mia Novak",
        password: "Default-Passw0rd!",
        email_verified: true,
        verify_email: false,
      },
    ]);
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
        connection: "Username-Password-Authentication",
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

  it.each(["archived", "restored"] as const)(
    "does nothing when an Account is %s",
    async (change) => {
      const tenant = fakeAuth0Tenant({ domain: link.domain });

      await onDevTenant()(accountEvent(change, { version: 2 }));

      expect(tenant.requests).toEqual([]);
    },
  );
});

describe("AccessSubscriber, on qa", () => {
  it("makes no User until qa can email new Owners (#157)", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });

    await ownersHandler({
      management: () => link,
      tenant: () => ({ kind: "qa" }),
    })(workerEvent("added"));

    expect(tenant.requests).toEqual([]);
  });
});
