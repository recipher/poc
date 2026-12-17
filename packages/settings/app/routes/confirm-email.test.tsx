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
import { fakeAuth0Tenant } from "../test/auth0";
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
async function started(user: ReturnType<typeof someone>) {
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
