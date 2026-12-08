import { signInAgainUrl } from "@poc/auth/react-router";
import { fakeNovu } from "@poc/inbox/testing/novu";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant } from "../test/auth0";
import { ada, renderPage } from "../test/render-page";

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

/** My Information, once it has loaded. */
async function myInformation() {
  return screen.findByRole("region", { name: "My Information" });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("My Information's name", () => {
  it("changes the name in Auth0, saying it shows from the next sign-in, with a toast", async () => {
    const user = userEvent.setup();
    const { auth0, management } = tenant();
    renderPage("/info", { management });
    const info = await myInformation();

    await user.click(within(info).getByRole("button", { name: "Change name" }));
    const form = within(info).getByRole("form", { name: "Change name" });
    expect(
      within(form).getByText(
        "Your new name shows in the header, and on the Changes you make, from your next sign-in.",
      ),
    ).toBeVisible();
    const field = within(form).getByRole("textbox", { name: "Name" });
    expect(field).toHaveValue("Ada Lovelace");
    await user.clear(field);
    await user.type(field, "Augusta Ada King");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved your name. It shows from your next sign-in.",
    );
    expect(auth0.users[0].name).toBe("Augusta Ada King");
  });

  it("shows the name saved in place of the form", async () => {
    const user = userEvent.setup();
    const { management } = tenant();
    renderPage("/info", { management });
    const info = await myInformation();

    await user.click(within(info).getByRole("button", { name: "Change name" }));
    const field = within(info).getByRole("textbox", { name: "Name" });
    await user.clear(field);
    await user.type(field, "  Augusta Ada King ");
    await user.click(within(info).getByRole("button", { name: "Save" }));

    expect(
      await within(info).findByText("Augusta Ada King", { exact: true }),
    ).toBeVisible();
    expect(within(info).queryByRole("form")).not.toBeInTheDocument();
    expect(
      within(info).getByRole("button", { name: "Change name" }),
    ).toBeVisible();
  });

  it("closes the form on Cancel, leaving the name as it was", async () => {
    const user = userEvent.setup();
    const { auth0, management } = tenant();
    renderPage("/info", { management });
    const info = await myInformation();

    await user.click(within(info).getByRole("button", { name: "Change name" }));
    await user.type(within(info).getByRole("textbox", { name: "Name" }), "x");
    await user.click(within(info).getByRole("button", { name: "Cancel" }));

    expect(within(info).queryByRole("form")).not.toBeInTheDocument();
    expect(
      within(info).getByText("Ada Lovelace", { exact: true }),
    ).toBeVisible();
    expect(auth0.requests).toEqual([]);
  });

  it("disables Change during an Impersonation, saying why", async () => {
    const { management } = tenant();
    renderPage("/info", { management, impersonating: true });
    const info = await myInformation();

    expect(
      within(info).getByRole("button", { name: "Change name" }),
    ).toBeDisabled();
    expect(
      within(info).getByText(
        "You can't change Ada Lovelace's name while you're signed in as them.",
      ),
    ).toBeVisible();
  });

  it.each([
    ["the name is only spaces", () => {}, "   ", "Enter a name."],
    [
      "Auth0 refuses",
      (auth0: ReturnType<typeof tenant>["auth0"]) =>
        auth0.refuseNext(503, "PATCH"),
      "Augusta Ada King",
      "Something went wrong. Try again.",
    ],
  ])(
    "keeps the form and what was typed when %s, with an error toast",
    async (_, refuse, typed, reason) => {
      const user = userEvent.setup();
      const { auth0, management } = tenant();
      refuse(auth0);
      renderPage("/info", { management });
      const info = await myInformation();

      await user.click(
        within(info).getByRole("button", { name: "Change name" }),
      );
      const form = within(info).getByRole("form", { name: "Change name" });
      const field = within(form).getByRole("textbox", { name: "Name" });
      await user.clear(field);
      await user.type(field, typed);
      await user.click(within(form).getByRole("button", { name: "Save" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        `Couldn't save your name: ${reason}`,
      );
      expect(field).toHaveValue(typed);
      expect(auth0.users[0].name).toBe("Ada Lovelace");
    },
  );
});

describe("My Information's email", () => {
  const apiUrl = "http://novu.test";
  const secretKey = "sk_test";

  /**
   * A User of their own for each test, since the file's tests share its
   * database.
   */
  function someone(name: string) {
    return {
      id: `auth0|${name}`,
      name,
      email: `${name}@example.com`,
      roles: [],
    };
  }

  /**
   * Novu, a tenant holding `user` and grace, and the deps for `user` on a
   * stage with its own tenant.
   */
  function changing(user: ReturnType<typeof someone>) {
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
    const deps = {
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
    };
    return { novu, auth0, deps };
  }

  /** A sign-in moments ago. */
  const signedIn = () => ({ signedInAt: new Date() });

  /** Opens the email form, types `email` and sends the link. */
  async function startChange(
    user: ReturnType<typeof userEvent.setup>,
    email: string,
  ) {
    const info = await myInformation();
    await user.click(
      within(info).getByRole("button", { name: "Change email" }),
    );
    const form = within(info).getByRole("form", { name: "Change email" });
    await user.type(
      within(form).getByRole("textbox", { name: "New email" }),
      email,
    );
    await user.click(within(form).getByRole("button", { name: "Send link" }));
    return form;
  }

  it("shows the User's email", async () => {
    renderPage("/info", { user: someone("ann") });
    const info = await myInformation();

    expect(within(info).getByText("ann@example.com")).toBeVisible();
  });

  it("emails a link to the new address, and shows the change pending until it expires, with a toast", async () => {
    const user = userEvent.setup();
    const ben = someone("ben");
    const { novu, deps } = changing(ben);
    renderPage("/info", deps, signedIn());

    await startChange(user, "ben.new@example.com");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "We've sent a link to ben.new@example.com. Follow it within 24 hours to change your email.",
    );
    const info = await myInformation();
    const pending = await within(info).findByRole("group", {
      name: "Pending email change",
    });
    expect(pending).toHaveTextContent(
      "Waiting for you to follow the link sent to ben.new@example.com",
    );
    expect(within(pending).getByText(/^Expires/)).toBeVisible();
    expect(within(info).queryByRole("form")).not.toBeInTheDocument();
    expect(novu.triggers).toHaveLength(1);
  });

  it("shows when the pending change expires, 24 hours after it was started", async () => {
    const user = userEvent.setup();
    const cat = someone("cat");
    const { deps } = changing(cat);
    const now = new Date(Date.UTC(2026, 11, 8, 10, 0));
    renderPage("/info", { ...deps, now: () => now }, { signedInAt: now });

    await startChange(user, "cat.new@example.com");

    const pending = await screen.findByRole("group", {
      name: "Pending email change",
    });
    expect(pending.querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-12-09T10:00:00.000Z",
    );
  });

  it("cancels the pending change, with a toast", async () => {
    const user = userEvent.setup();
    const dee = someone("dee");
    const { deps } = changing(dee);
    renderPage("/info", deps, signedIn());
    await startChange(user, "dee.new@example.com");
    const pending = await screen.findByRole("group", {
      name: "Pending email change",
    });

    await user.click(
      within(pending).getByRole("button", { name: "Cancel change" }),
    );

    expect(
      await screen.findByText("Cancelled the change to dee.new@example.com."),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole("group", { name: "Pending email change" }),
      ).not.toBeInTheDocument(),
    );
  });

  it.each([
    [
      "an email another User has",
      "grace@example.com",
      "That email is already in use",
    ],
    ["the User's own email", "eve@example.com", "That's already your email."],
    [
      "an address that isn't an email",
      "eve@example",
      "Enter an email address.",
    ],
  ])(
    "refuses %s, keeping the form and what was typed, with an error toast",
    async (_, typed, reason) => {
      const user = userEvent.setup();
      const eve = someone("eve");
      const { novu, deps } = changing(eve);
      renderPage("/info", deps, signedIn());

      const form = await startChange(user, typed);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        `Couldn't change your email: ${reason}`,
      );
      expect(
        within(form).getByRole("textbox", { name: "New email" }),
      ).toHaveValue(typed);
      expect(novu.triggers).toEqual([]);
    },
  );

  it("sends the whole window to sign in again, coming back to the form with the email typed, when the User signed in over 5 minutes ago", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const fay = someone("fay");
    const { novu, deps } = changing(fay);
    renderPage("/info", deps, {
      signedInAt: new Date(Date.now() - 6 * 60_000),
    });

    await startChange(user, "fay.new@example.com");

    const again = signInAgainUrl("/info?email=fay.new%40example.com");
    await waitFor(() => expect(open).toHaveBeenCalledWith(again, "_top"));
    // In case the browser stops a frame sending the window away.
    const link = await screen.findByRole("link", { name: "Sign in again" });
    expect(link).toHaveAttribute("href", again);
    expect(link).toHaveAttribute("target", "_top");
    expect(novu.triggers).toEqual([]);
  });

  it("comes back to the Shell URL of the form when framed", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const gil = someone("gil");
    const { deps } = changing(gil);
    renderPage("/info", deps, { shellOrigin: "https://platform.test" });

    await startChange(user, "gil.new@example.com");

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        signInAgainUrl(
          "https://platform.test/settings/info?email=gil.new%40example.com",
        ),
        "_top",
      ),
    );
  });

  it("opens the form with the email typed before signing in again", async () => {
    const hal = someone("hal");
    const { deps } = changing(hal);
    renderPage("/info?email=hal.new%40example.com", deps, signedIn());
    const info = await myInformation();

    const form = within(info).getByRole("form", { name: "Change email" });
    expect(
      within(form).getByRole("textbox", { name: "New email" }),
    ).toHaveValue("hal.new@example.com");
  });

  it("disables Change on a stage that shares the dev tenant, saying why", async () => {
    const { deps } = changing(someone("ike"));
    renderPage("/info", { ...deps, sharesDevTenant: true }, signedIn());
    const info = await myInformation();

    expect(
      within(info).getByRole("button", { name: "Change email" }),
    ).toBeDisabled();
    expect(
      within(info).getByText(
        "Changing your email is off on this stage, which shares its sign-in with other stages: their records would keep your old email.",
      ),
    ).toBeVisible();
  });

  // Its link can't be emailed: infra/novu.ts' `emailStages`.
  it("disables Change on a stage that doesn't send email, saying why", async () => {
    const { deps } = changing(someone("ivo"));
    renderPage("/info", { ...deps, sendsEmail: false }, signedIn());
    const info = await myInformation();

    expect(
      within(info).getByRole("button", { name: "Change email" }),
    ).toBeDisabled();
    expect(
      within(info).getByText(
        "Changing your email is off on this stage, which doesn't send email yet: we couldn't send you the link to confirm it.",
      ),
    ).toBeVisible();
  });

  it("disables Change during an Impersonation, saying why", async () => {
    const { deps } = changing(someone("jan"));
    renderPage("/info", { ...deps, impersonating: true }, signedIn());
    const info = await myInformation();

    expect(
      within(info).getByRole("button", { name: "Change email" }),
    ).toBeDisabled();
    expect(
      within(info).getByText(
        "You can't change jan's email while you're signed in as them.",
      ),
    ).toBeVisible();
  });
});
