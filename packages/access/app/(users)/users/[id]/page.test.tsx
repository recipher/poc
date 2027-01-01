import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { selfAdministratorRefusal } from "../../../lib/users";
import { aUser, fakeApi, somePermissions } from "../../../../testing/api";
import { navigateTo } from "../../../../testing/next";
import { renderPage } from "../../../../testing/render";
import SelectedUserLayout from "./layout";
import PermissionsPage from "./page";

vi.mock("next/navigation", () => import("../../../../testing/next"));
vi.mock("next/link", () => import("../../../../testing/next"));

const bob = aUser({ id: "auth0|bob", name: "Bob Okafor", email: "bob@x.com" });

function renderAt(url: string, options?: { signedInId?: string }) {
  navigateTo(url);
  return renderPage(
    <SelectedUserLayout>
      <PermissionsPage />
    </SelectedUserLayout>,
    options,
  );
}

/** The page's header, found even while a dialog hides the page. */
function banner() {
  return within(screen.getByRole("banner", { hidden: true }));
}

function administratorSwitch() {
  return screen.findByRole("switch", { name: "Administrator" });
}

describe("a User's Permissions tab", () => {
  it("is the page at their own address, beside Sign-ins, keeping the list's search", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob?q=bo");

    const tabs = within(
      await screen.findByRole("navigation", { name: "User" }),
    );
    expect(tabs.getByRole("link", { name: "Permissions" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(tabs.getByRole("link", { name: "Permissions" })).toHaveAttribute(
      "href",
      "/users/auth0%7Cbob?q=bo",
    );
    expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "href",
      "/users/auth0%7Cbob/sign-ins?q=bo",
    );
    expect(tabs.getByRole("link", { name: "Sign-ins" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows whether they're an Administrator, with the badge in their header", async () => {
    fakeApi([bob], {
      permissions: { "auth0|bob": somePermissions({ administrator: true }) },
    });
    renderAt("/users/auth0%7Cbob");

    expect(await administratorSwitch()).toBeChecked();
    expect(banner().getByText("Administrator")).toBeVisible();
  });

  it("shows no badge for a User who isn't one", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    expect(await administratorSwitch()).not.toBeChecked();
    expect(banner().queryByText("Administrator")).toBeNull();
  });

  it("makes them an Administrator once confirmed", async () => {
    const api = fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    fireEvent.click(await administratorSwitch());
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByRole("heading", {
        name: "Make Bob Okafor an Administrator?",
      }),
    ).toBeVisible();
    expect(dialog.getByText(/see and do everything/)).toBeVisible();
    expect(dialog.getByText(/make and remove Administrators/)).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Make" }));

    expect(
      await screen.findByText("Made Bob Okafor an Administrator"),
    ).toBeVisible();
    expect(await administratorSwitch()).toBeChecked();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(banner().getByText("Administrator")).toBeVisible();
    expect(api.requests).toContainEqual({
      method: "PATCH",
      path: "/api/users/auth0%7Cbob/permissions",
      body: { administrator: true },
    });
  });

  it("changes nothing when making them one is cancelled", async () => {
    const api = fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    fireEvent.click(await administratorSwitch());
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );

    expect(await administratorSwitch()).not.toBeChecked();
    expect(api.requests.map(({ method }) => method)).not.toContain("PATCH");
  });

  it("removes them as an Administrator once confirmed", async () => {
    fakeApi([bob], {
      permissions: { "auth0|bob": somePermissions({ administrator: true }) },
    });
    renderAt("/users/auth0%7Cbob");

    fireEvent.click(await administratorSwitch());
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByRole("heading", {
        name: "Remove Bob Okafor as an Administrator?",
      }),
    ).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));

    expect(
      await screen.findByText("Bob Okafor is no longer an Administrator"),
    ).toBeVisible();
    expect(await administratorSwitch()).not.toBeChecked();
    expect(banner().queryByText("Administrator")).toBeNull();
  });

  it("can't remove yourself", async () => {
    fakeApi([bob], {
      permissions: { "auth0|bob": somePermissions({ administrator: true }) },
    });
    renderAt("/users/auth0%7Cbob", { signedInId: "auth0|bob" });

    expect(await administratorSwitch()).toBeDisabled();
    expect(screen.getByText(selfAdministratorRefusal)).toBeVisible();
  });

  it("can't be turned without can_manage_administrators", async () => {
    fakeApi([bob], {
      permissions: {
        "auth0|bob": somePermissions({ canManageAdministrators: false }),
      },
    });
    renderAt("/users/auth0%7Cbob");

    expect(await administratorSwitch()).toBeDisabled();
    expect(
      screen.getByText(
        "Only those who can manage Administrators can change this.",
      ),
    ).toBeVisible();
  });

  it("says in the dialog that it couldn't make them one, leaving the switch off", async () => {
    const api = fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");
    const toggle = await administratorSwitch();
    api.refuse(
      503,
      "FGA is unavailable: try again in a moment",
      "/api/users/auth0%7Cbob/permissions",
    );

    fireEvent.click(toggle);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Make",
      }),
    );

    expect(
      await within(screen.getByRole("dialog")).findByRole("alert"),
    ).toHaveTextContent(
      "Couldn’t make Bob Okafor an Administrator: something went wrong. Try again.",
    );
    expect(toggle).not.toBeChecked();
  });

  it("says when FGA couldn't say what they have", async () => {
    const api = fakeApi([bob]);
    api.refuse(
      503,
      "FGA is unavailable: try again in a moment",
      "/api/users/auth0%7Cbob/permissions",
    );
    renderAt("/users/auth0%7Cbob");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load their Permissions.",
    );
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("says why there are none for a User with no email, with nothing to try again", async () => {
    const noEmail = "This User has no email, which FGA knows them by.";
    fakeApi([bob]).refuse(409, noEmail, "/api/users/auth0%7Cbob/permissions");
    renderAt("/users/auth0%7Cbob");

    expect(await screen.findByText(noEmail)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("what a User owns", () => {
  it("counts what they own, each linking to its page in its App", async () => {
    fakeApi([bob], {
      permissions: {
        "auth0|bob": somePermissions({
          owns: { workers: ["w1"], accounts: ["a1", "a2"] },
        }),
      },
    });
    renderAt("/users/auth0%7Cbob");

    const owns = within(await screen.findByRole("region", { name: "Owns" }));
    expect(owns.getByText(/1 Worker, 2 Accounts/)).toBeVisible();
    expect(owns.getByText(/and their Accounts’ Workers/)).toBeVisible();
    expect(owns.getByRole("link", { name: "Worker 1" })).toHaveAttribute(
      "href",
      "https://shell.test/worker/workers/w1",
    );
    expect(owns.getByRole("link", { name: "Account 2" })).toHaveAttribute(
      "href",
      "https://shell.test/account/accounts/a2",
    );
  });

  it("counts a Worker's Owner's one Worker, without their Accounts' Workers", async () => {
    fakeApi([bob], {
      permissions: {
        "auth0|bob": somePermissions({
          owns: { workers: ["w1"], accounts: [] },
        }),
      },
    });
    renderAt("/users/auth0%7Cbob");

    const owns = within(await screen.findByRole("region", { name: "Owns" }));
    expect(owns.getByText(/1 Worker/)).toBeVisible();
    expect(owns.queryByText(/Accounts’ Workers/)).toBeNull();
  });

  it("says a User who owns nothing sees nothing", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    const owns = within(await screen.findByRole("region", { name: "Owns" }));
    expect(
      owns.getByText("Nothing: they see no Workers or Accounts."),
    ).toBeVisible();
  });

  it("says an Administrator sees every Worker and Account, still listing what they own", async () => {
    fakeApi([bob], {
      permissions: {
        "auth0|bob": somePermissions({
          administrator: true,
          owns: { workers: [], accounts: ["a1"] },
        }),
      },
    });
    renderAt("/users/auth0%7Cbob");

    const owns = within(await screen.findByRole("region", { name: "Owns" }));
    expect(
      owns.getByText("As an Administrator, they see every Worker and Account."),
    ).toBeVisible();
    expect(owns.getByRole("link", { name: "Account 1" })).toBeVisible();
  });
});

describe("a User's Operations teams", () => {
  it("lists each, linking to its Members tab in Entities", async () => {
    fakeApi([bob], {
      permissions: {
        "auth0|bob": somePermissions({ operationsTeams: ["t1", "t2"] }),
      },
    });
    renderAt("/users/auth0%7Cbob");

    const teams = within(
      await screen.findByRole("region", { name: "Operations teams" }),
    );
    expect(
      teams.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual([
      "https://shell.test/entities/teams/t1/members",
      "https://shell.test/entities/teams/t2/members",
    ]);
    expect(
      teams.getByRole("link", { name: "Operations team 1" }),
    ).toBeVisible();
    expect(
      teams.getByText(
        "They’re in 2 Operations teams. What each lets them do depends on its Team kind.",
      ),
    ).toBeVisible();
    expect(teams.queryByText(/files/)).toBeNull();
  });

  it("says a User in none is in none", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    const teams = within(
      await screen.findByRole("region", { name: "Operations teams" }),
    );
    expect(
      teams.getByText("They aren’t in any Operations team."),
    ).toBeVisible();
    expect(teams.queryByRole("link")).toBeNull();
  });
});
