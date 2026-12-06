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
