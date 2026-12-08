import { screen, within } from "@testing-library/react";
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
