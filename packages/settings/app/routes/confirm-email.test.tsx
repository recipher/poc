import {
  type EmailChangedEvent,
  type SessionEndedEvent,
  shellDetailTypes,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSettingsData, type SettingsDeps } from "../data/settings.server";
import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant, type TenantGrant } from "../test/auth0";
import { db } from "../test/db";
import { renderPage, testDeps } from "../test/render-page";

const domain = "tenant.test";
const apiUrl = "http://novu.test";
const secretKey = "sk_test";
const signOutUrl = "https://tenant.test/oidc/logout?client_id=shell";

/**
 * A User of their own for each test, since the file's tests share its
 * database.
 */
function someone(name: string) {
  return {
    id: `auth0|${name}`,
    name,
    email: `${name}@example.com`,
  };
}

/**
 * Novu, a tenant holding `user` and grace, a publisher, and the deps for
 * `user` on a stage with its own tenant, with an Email change to
 * `<name>.new@example.com` started: its link's token.
 */
async function started(
  user: ReturnType<typeof someone>,
  grants: TenantGrant[] = [],
) {
  const novu = fakeNovu({ apiUrl, secretKey });
  const auth0 = fakeAuth0Tenant({
    domain,
    users: [
      { user_id: user.id, email: user.email, email_verified: true },
      {
        user_id: "auth0|grace",
        email: "grace@example.com",
        email_verified: true,
      },
    ],
    grants,
  });
  const publisher = memoryPublisher<EmailChangedEvent | SessionEndedEvent>();
  const deps: Partial<SettingsDeps> = {
    user,
    management: managementClient({
      domain,
      clientId: "settings-management",
      clientSecret: "secret",
    }),
    novu: { apiUrl, secretKey },
    sendsEmail: true,
    shellUrl: "https://platform.test",
    sharesDevTenant: false,
    publisher,
  };
  const settings = createSettingsData(testDeps(deps));
  await settings.startEmailChange(`${user.name}.new@example.com`, {
    authTime: new Date(),
  });
  const { link } = novu.triggers.at(-1)!.payload as { link: string };
  const token = new URL(link).searchParams.get("token")!;
  return { auth0, publisher, deps, settings, token };
}

const gateway = "https://mcp.example.com/mcp";

/** What Settings has of the gateway, on a stage with one. */
const connectionsSetup = {
  gateway,
  externalAgents: [{ clientId: "claude", name: "Claude" }],
};

/** A User's grant to Claude, for the gateway unless told otherwise. */
const grant = (
  id: string,
  user_id: string,
  audience = gateway,
): TenantGrant => ({
  id,
  clientID: "claude",
  user_id,
  audience,
  scope: ["read:tools"],
});

/** The confirmation page, once it has loaded. */
function confirmation() {
  return screen.findByRole("region", { name: "Confirm your new email" });
}

/** Where `window.open` sent the whole window, if anywhere. */
function opened() {
  return vi.spyOn(window, "open").mockImplementation(() => null);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the confirmation page", () => {
  it("asks for a click to confirm, rather than confirming as it opens, warning that the Notifications so far stay with the old email", async () => {
    const ava = someone("ava");
    const { auth0, publisher, deps, token } = await started(ava);

    renderPage(`/info/confirm-email?token=${token}`, deps);
    const page = await confirmation();

    expect(page).toHaveTextContent(
      "Change the email you sign in with from ava@example.com to ava.new@example.com?",
    );
    expect(within(page).getByRole("note")).toHaveTextContent(
      "Your Notifications so far stay with ava@example.com: you won’t see them once you’ve changed it.",
    );
    expect(
      within(page).getByRole("button", { name: "Confirm new email" }),
    ).toBeEnabled();
    expect(auth0.requests.filter((r) => r.startsWith("PATCH"))).toEqual([]);
    expect(publisher.published).toEqual([]);
  });

  it("confirms on the click, ends the Session everywhere, and leaves through sign-out at the top level", async () => {
    const user = userEvent.setup();
    const bo = someone("bo");
    const { auth0, publisher, deps, token } = await started(bo);
    const endSession = vi.fn(async () => {});
    const open = opened();
    renderPage(`/info/confirm-email?token=${token}`, deps, {
      endSession,
      signOutUrl,
      sid: "sid-bo",
    });
    const page = await confirmation();

    await user.click(
      within(page).getByRole("button", { name: "Confirm new email" }),
    );

    expect(
      await screen.findByText(
        "Your email is now bo.new@example.com. Signing you out, to sign in again with it…",
      ),
    ).toBeVisible();
    expect(auth0.users[0].email).toBe("bo.new@example.com");
    // `Email changed`, then `Session ended` for Service's Trails (ADR 0037).
    expect(publisher.published).toMatchObject([
      { detail: { to: "bo.new@example.com" } },
      {
        detailType: shellDetailTypes.sessionEnded,
        detail: { sid: "sid-bo" },
      },
    ]);
    expect(endSession).toHaveBeenCalledOnce();
    // At the top level here: framed, it asks the Shell to do this. An
    // effect opens it, which can run a tick after the render above.
    await waitFor(() => expect(open).toHaveBeenCalledWith(signOutUrl, "_top"));
    expect(screen.getByRole("link", { name: "Sign out" })).toHaveAttribute(
      "href",
      signOutUrl,
    );
  });

  it("says so when the Session can't be ended, staying until a retry ends it everywhere, and only then leaving through sign-out", async () => {
    const user = userEvent.setup();
    const lu = someone("lu");
    const { auth0, publisher, deps, token } = await started(lu);
    const endSession = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("The sign-out record is unavailable"))
      .mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const open = opened();
    renderPage(`/info/confirm-email?token=${token}`, deps, {
      endSession,
      signOutUrl,
      sid: "sid-lu",
    });
    const page = await confirmation();

    await user.click(
      within(page).getByRole("button", { name: "Confirm new email" }),
    );

    expect(
      await screen.findByText(
        "Your email is now lu.new@example.com, but we couldn’t sign you out everywhere, so you’re still signed in with your old one.",
      ),
    ).toBeVisible();
    expect(auth0.users[0].email).toBe("lu.new@example.com");
    expect(publisher.published).toHaveLength(1);
    expect(open).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Sign out everywhere" }),
    );

    expect(
      await screen.findByText(
        "Your email is now lu.new@example.com. Signing you out, to sign in again with it…",
      ),
    ).toBeVisible();
    expect(endSession).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(open).toHaveBeenCalledWith(signOutUrl, "_top"));
    // `Session ended` once, only when the Session did end.
    expect(publisher.published).toMatchObject([
      { detail: { to: "lu.new@example.com" } },
      {
        detailType: shellDetailTypes.sessionEnded,
        detail: { sid: "sid-lu" },
      },
    ]);
  });

  it("ends the User's Connections, and nothing else of theirs or anyone's", async () => {
    const user = userEvent.setup();
    const mo = someone("mo");
    const { auth0, deps, token } = await started(mo, [
      grant("1", mo.id),
      grant("other-api", mo.id, "https://other.example.com"),
      grant("graces", "auth0|grace"),
    ]);
    const open = opened();
    renderPage(
      `/info/confirm-email?token=${token}`,
      { ...deps, connectionsSetup },
      { signOutUrl },
    );

    await user.click(
      within(await confirmation()).getByRole("button", {
        name: "Confirm new email",
      }),
    );

    await waitFor(() => expect(open).toHaveBeenCalledWith(signOutUrl, "_top"));
    expect(auth0.users[0].email).toBe("mo.new@example.com");
    expect(auth0.grants.map(({ id }) => id)).toEqual(["other-api", "graces"]);
  });

  it("ends them for a change someone else asked for too", async () => {
    const user = userEvent.setup();
    const ned = someone("ned");
    const { auth0, deps, token } = await started(ned, [grant("1", ned.id)]);
    await db
      .updateTable("emailChanges")
      .set({
        askedBy: { id: "auth0|al", name: "Al", email: "al@example.com" },
      })
      .where("userId", "=", ned.id)
      .execute();
    const open = opened();
    renderPage(
      `/info/confirm-email?token=${token}`,
      { ...deps, connectionsSetup },
      { signOutUrl },
    );

    await user.click(
      within(await confirmation()).getByRole("button", {
        name: "Confirm new email",
      }),
    );

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(auth0.grants).toEqual([]);
  });

  it("says so when the Connections can't be ended: the email has changed and the Session ended, and it leaves only when told to", async () => {
    const user = userEvent.setup();
    const oz = someone("oz");
    const { auth0, publisher, deps, token } = await started(oz, [
      grant("1", oz.id),
    ]);
    const endSession = vi.fn(async () => {});
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const open = opened();
    auth0.refuseNext(503, "DELETE");
    renderPage(
      `/info/confirm-email?token=${token}`,
      { ...deps, connectionsSetup },
      { endSession, signOutUrl },
    );

    await user.click(
      within(await confirmation()).getByRole("button", {
        name: "Confirm new email",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn’t end your Connections, so External agents may still be able to read as you. Once you’ve signed in again, disconnect them in Settings, under Connections.",
    );
    expect(screen.getByText(/Your email is now/)).toHaveTextContent(
      "Your email is now oz.new@example.com.",
    );
    expect(auth0.users[0].email).toBe("oz.new@example.com");
    expect(publisher.published).toHaveLength(1);
    expect(endSession).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(
      "Couldn't end the User's Connections after an Email change",
      expect.objectContaining({ status: 503 }),
    );
    expect(open).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(open).toHaveBeenCalledWith(signOutUrl, "_top");
  });

  it("doesn't wait for a stalled Auth0 to end the Connections: the email has changed, the Session ends, and it says so", async () => {
    const user = userEvent.setup();
    const rae = someone("rae");
    const { auth0, deps, token } = await started(rae, [grant("1", rae.id)]);
    const endSession = vi.fn(async () => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    // The wait, in a hundredth of its time.
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
      timeout(ms / 100),
    );
    const stalled = auth0.holdNext("GET", "/api/v2/grants");
    renderPage(
      `/info/confirm-email?token=${token}`,
      { ...deps, connectionsSetup },
      { endSession, signOutUrl },
    );

    await user.click(
      within(await confirmation()).getByRole("button", {
        name: "Confirm new email",
      }),
    );
    await stalled.reached;

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn’t end your Connections",
    );
    expect(screen.getByText(/Your email is now/)).toHaveTextContent(
      "Your email is now rae.new@example.com.",
    );
    expect(auth0.users[0].email).toBe("rae.new@example.com");
    expect(endSession).toHaveBeenCalledOnce();
  });

  it("says both when neither the Connections nor the Session can be ended, and leaves once the Session has", async () => {
    const user = userEvent.setup();
    const pam = someone("pam");
    const { auth0, deps, token } = await started(pam, [grant("1", pam.id)]);
    const failed = new Error("The sign-out record is unavailable");
    const endSession = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(failed)
      .mockRejectedValueOnce(failed)
      .mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const open = opened();
    auth0.refuseNext(503, "GET", "/api/v2/grants");
    renderPage(
      `/info/confirm-email?token=${token}`,
      { ...deps, connectionsSetup },
      { endSession, signOutUrl },
    );

    await user.click(
      within(await confirmation()).getByRole("button", {
        name: "Confirm new email",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn’t end your Connections",
    );
    const signOut = screen.getByRole("button", { name: "Sign out everywhere" });
    await user.click(signOut);
    await waitFor(() => expect(endSession).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(signOut).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn’t end your Connections",
    );
    expect(open).not.toHaveBeenCalled();

    await user.click(signOut);

    await waitFor(() => expect(open).toHaveBeenCalledWith(signOutUrl, "_top"));
  });

  it("asks Auth0 for no grants on a stage without the gateway", async () => {
    const user = userEvent.setup();
    const quin = someone("quin");
    const { auth0, deps, token } = await started(quin);
    const open = opened();
    renderPage(`/info/confirm-email?token=${token}`, deps, { signOutUrl });

    await user.click(
      within(await confirmation()).getByRole("button", {
        name: "Confirm new email",
      }),
    );

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(auth0.requests.filter((r) => r.includes("grants"))).toEqual([]);
  });

  it.each([
    [
      "expired",
      "cy",
      async ({ deps }: Started) => ({
        ...deps,
        now: () => new Date(Date.now() + 25 * 60 * 60 * 1000),
      }),
      "This link has expired.",
    ],
    [
      "replaced",
      "di",
      async ({ deps, settings }: Started) => {
        await settings.startEmailChange("di.newer@example.com", {
          authTime: new Date(),
        });
        return deps;
      },
      "This link was replaced by a newer one: follow the link in the latest email.",
    ],
    [
      "cancelled",
      "ed",
      async ({ deps, settings }: Started) => {
        await settings.cancelEmailChange();
        return deps;
      },
      "This email change was cancelled.",
    ],
    [
      "already confirmed",
      "fi",
      async ({ deps, settings, token }: Started) => {
        await settings.confirmEmailChange(token);
        return deps;
      },
      "This email change is already confirmed.",
    ],
    [
      "another User's",
      "gy",
      async ({ deps }: Started) => ({ ...deps, user: someone("grace") }),
      "This link isn't for you: check you're signed in as the User who asked for it.",
    ],
  ] as const)(
    "says a link that's %s is so, and links back to My Information",
    async (_, name, arrange, message) => {
      const begun = await started(someone(name));
      const deps = await arrange(begun);

      renderPage(`/info/confirm-email?token=${begun.token}`, deps);

      const page = await screen.findByRole("region", {
        name: "Email change",
      });
      expect(page).toHaveTextContent(message);
      expect(
        within(page).queryByRole("button", { name: "Confirm new email" }),
      ).not.toBeInTheDocument();
      expect(
        within(page).getByRole("link", { name: "Back to My Information" }),
      ).toHaveAttribute("href", "/info");
    },
  );

  it("says an unknown link is unknown, rather than another User's", async () => {
    const { deps } = await started(someone("hal"));

    renderPage(`/info/confirm-email?token=${"A".repeat(43)}`, deps);

    expect(
      await screen.findByRole("region", { name: "Email change" }),
    ).toHaveTextContent(
      "We don't know this link: check you followed the whole link from the latest email, or start again from My Information.",
    );
  });

  it("says so when the email was taken since the link was sent, staying signed in", async () => {
    const user = userEvent.setup();
    const ike = someone("ike");
    const { auth0, deps, token } = await started(ike);
    const endSession = vi.fn(async () => {});
    renderPage(`/info/confirm-email?token=${token}`, deps, { endSession });
    const page = await confirmation();
    auth0.users.push({
      user_id: "auth0|taker",
      email: "ike.new@example.com",
      email_verified: true,
    });

    await user.click(
      within(page).getByRole("button", { name: "Confirm new email" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't change your email: That email is already in use",
    );
    expect(endSession).not.toHaveBeenCalled();
  });

  it("says so when Auth0 fails, staying signed in, so the User can try again", async () => {
    const user = userEvent.setup();
    const jo = someone("jo");
    const { auth0, deps, token } = await started(jo);
    const endSession = vi.fn(async () => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage(`/info/confirm-email?token=${token}`, deps, { endSession });
    const page = await confirmation();
    auth0.refuseNext(503, "PATCH");

    await user.click(
      within(page).getByRole("button", { name: "Confirm new email" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't change your email: Something went wrong. Try again.",
    );
    expect(endSession).not.toHaveBeenCalled();
    expect(
      within(page).getByRole("button", { name: "Confirm new email" }),
    ).toBeEnabled();
  });

  it("refuses during an Impersonation", async () => {
    const { deps, token } = await started(someone("kai"));

    renderPage(`/info/confirm-email?token=${token}`, {
      ...deps,
      impersonating: true,
    });

    expect(
      await screen.findByRole("region", { name: "Email change" }),
    ).toHaveTextContent(
      "You can't confirm an email change for a User you're signed in as.",
    );
  });
});

type Started = Awaited<ReturnType<typeof started>>;
