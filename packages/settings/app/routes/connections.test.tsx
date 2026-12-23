import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSettingsData } from "../data/settings.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant, type TenantGrant } from "../test/auth0";
import { ada, renderPage, tenantDomain, testDeps } from "../test/render-page";

const gateway = "https://mcp.example.com/mcp";
const claudeId = "claude-at-auth0";

/** A grant of ada's, to Claude for the gateway, unless told otherwise. */
const grant = (id: string, over: Partial<TenantGrant> = {}): TenantGrant => ({
  id,
  clientID: claudeId,
  user_id: ada.id,
  audience: gateway,
  scope: ["read:tools"],
  ...over,
});

/** What the Section needs on a stage with the gateway. */
const withGateway = () => ({
  connectionsSetup: {
    gateway,
    externalAgents: [{ clientId: claudeId, name: "Claude" }],
  },
  management: managementClient({
    domain: tenantDomain,
    clientId: "settings-management",
    clientSecret: "secret",
  }),
});

/** The External agents listed, by name. */
async function listed() {
  const list = await screen.findByRole("list", { name: "Your Connections" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => within(item).getByText(/Claude|Unknown/).textContent);
}

/** Opens the dialog for `name` and confirms it. */
async function disconnect(name: string) {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("button", { name: `Disconnect ${name}` }),
  );
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Disconnect" }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Connections Section", () => {
  it("lists the External agents the User has connected, and explains disconnecting inside one", async () => {
    fakeAuth0Tenant({ domain: tenantDomain, grants: [grant("1")] });
    renderPage("/connections", withGateway());

    expect(await listed()).toEqual(["Claude"]);
    expect(
      screen.getByText(/Disconnecting inside an External agent/),
    ).toHaveTextContent("still listed here until you disconnect it here too");
    expect(screen.queryByText(gateway)).not.toBeInTheDocument();
  });

  it("shows a client that isn't approved as unknown, and can disconnect it", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1"), grant("2", { clientID: "someone-else" })],
    });
    renderPage("/connections", withGateway());

    expect(await listed()).toEqual(["Claude", "Unknown External agent"]);
    await disconnect("Unknown External agent");

    await waitFor(() =>
      expect(tenant.grants.map(({ id }) => id)).toEqual(["1"]),
    );
  });

  it("lists no other User's grant, and none for anything but the gateway", async () => {
    fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [
        grant("bobs", { user_id: "auth0|bob" }),
        grant("other", { audience: `https://${tenantDomain}/api/v2/` }),
      ],
    });
    renderPage("/connections", withGateway());

    expect(await screen.findByRole("note")).toHaveTextContent(
      "You have no Connections.",
    );
    expect(screen.queryByRole("list", { name: "Your Connections" })).toBeNull();
  });

  it("gives the address to connect with when there are none", async () => {
    fakeAuth0Tenant({ domain: tenantDomain });
    renderPage("/connections", withGateway());

    expect(await screen.findByText(gateway)).toBeVisible();
  });

  it("asks first, saying how long it takes, and Cancel leaves the Connection", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1")],
    });
    const user = userEvent.setup();
    renderPage("/connections", withGateway());

    await user.click(
      await screen.findByRole("button", { name: "Disconnect Claude" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Disconnect Claude?",
    });
    expect(dialog).toHaveTextContent("up to 10 minutes");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await listed()).toEqual(["Claude"]);
    expect(tenant.grants).toHaveLength(1);
  });

  it("deletes the grant once confirmed, and only that", async () => {
    const others = [
      grant("bobs", { user_id: "auth0|bob" }),
      grant("other-api", { audience: "https://other.example.com" }),
      grant("other-agent", { clientID: "someone-else" }),
    ];
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1"), ...others],
    });
    renderPage("/connections", withGateway());

    await disconnect("Claude");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Disconnected Claude. It can take up to 10 minutes to stop.",
    );
    await waitFor(async () =>
      expect(await listed()).toEqual(["Unknown External agent"]),
    );
    expect(tenant.grants).toEqual(others);
  });

  it("says when Auth0 can't be read, rather than that there are none, and tries again", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1")],
    });
    tenant.refuseNext(503, "GET");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage("/connections", withGateway());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load your Connections",
    );
    expect(screen.queryByText("You have no Connections.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await listed()).toEqual(["Claude"]);
  });

  it("keeps the Connection listed when Auth0 won't delete it, and says so", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1")],
    });
    tenant.refuseNext(429, "DELETE");
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage("/connections", withGateway());

    await disconnect("Claude");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t disconnect Claude, so it can still read as you. Try again.",
    );
    expect(await listed()).toEqual(["Claude"]);
  });

  it("shows nothing of the Impersonated User's, asking Auth0 nothing", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1")],
    });
    renderPage("/connections", { ...withGateway(), impersonating: true });

    expect(
      await screen.findByText(
        "You’re impersonating this User, so you can’t see or end their Connections. Only they can.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Claude/)).toBeNull();
    expect(screen.queryByText("You have no Connections.")).toBeNull();
    expect(tenant.requests).toEqual([]);
  });

  it("says Connections aren't available on a stage without the gateway", async () => {
    renderPage("/connections");

    expect(
      await screen.findByText("Connections aren’t available on this stage."),
    ).toBeVisible();
    expect(screen.queryByText("You have no Connections.")).toBeNull();
  });
});

describe("Disconnect on the server", () => {
  const settings = (over = {}) =>
    createSettingsData(testDeps({ ...withGateway(), ...over }));

  it("is refused during an Impersonation, deleting nothing", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [grant("1")],
    });

    expect(
      await settings({ impersonating: true }).disconnect(claudeId),
    ).toEqual({ ok: false, failure: "impersonating" });
    expect(tenant.requests).toEqual([]);
  });

  it("reaches no other User's grant and none for another API, whatever is asked for", async () => {
    const tenant = fakeAuth0Tenant({
      domain: tenantDomain,
      grants: [
        grant("bobs", { user_id: "auth0|bob" }),
        grant("api", { audience: "https://other.example.com" }),
      ],
    });

    await settings().disconnect(claudeId);
    await settings().disconnect("bobs");
    await settings().disconnect("api");

    expect(tenant.grants).toHaveLength(2);
  });

  it("succeeds when it's already gone, as from another window", async () => {
    fakeAuth0Tenant({ domain: tenantDomain });

    expect(await settings().disconnect(claudeId)).toEqual({
      ok: true,
      value: undefined,
    });
  });
});
