import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { UnmigratedSlug } from "../apps";
import { ChromeInIsolation, IsolatedLayout } from "./isolated-layout";

// Stand-in Unmigrated Applications: Payroll isn't gated, Pensions is.
vi.mock("../apps", async (importOriginal) => {
  const { BanknotesIcon, BuildingLibraryIcon } =
    await import("@heroicons/react/20/solid");
  return {
    ...(await importOriginal<typeof import("../apps")>()),
    unmigratedApplications: [
      {
        slug: "payroll",
        label: "Payroll",
        icon: BanknotesIcon,
        after: "account",
      },
      {
        slug: "pensions",
        label: "Pensions",
        icon: BuildingLibraryIcon,
        gated: true,
        after: "worker",
      },
    ],
  };
});

const user = {
  id: "1",
  name: "Ada Lovelace",
  email: "ada@example.com",
};
const ada = user;

function renderAt(path: string, element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
}

describe("IsolatedLayout", () => {
  it("marks its own entry current on every page, leading to its `/`", () => {
    renderAt(
      "/jobs/42",
      <IsolatedLayout
        slug="worker"
        sidebarOpen={false}
        user={user}
        visibleApps={["worker", "account", "holidays", "access", "service"]}
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });

    const own = within(nav).getByRole("link", { name: "Worker" });
    expect(own).toHaveAttribute("href", "/");
    expect(own).toHaveAttribute("aria-current", "page");
    for (const name of ["Home", "Account", "Holidays", "Access", "Service"]) {
      expect(within(nav).getByRole("link", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("leads the user menu's Settings to its own `/` in Settings' Isolation", async () => {
    const userEvents = userEvent.setup();
    renderAt(
      "/info",
      <IsolatedLayout
        slug="settings"
        sidebarOpen={false}
        user={user}
        visibleApps={[]}
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );
    // Reached from the Shell header, it has no entry in the sidebar.
    expect(
      within(screen.getByRole("navigation", { name: "Apps" })).queryByRole(
        "link",
        { name: "Settings" },
      ),
    ).not.toBeInTheDocument();

    await userEvents.click(
      screen.getByRole("button", { name: "Ada Lovelace" }),
    );
    const settings = within(await screen.findByRole("menu")).getByRole(
      "menuitem",
      { name: "Settings" },
    );

    expect(settings).toHaveAttribute("href", "/");
    expect(settings).not.toHaveAttribute("aria-disabled");
  });

  it("shows each Unmigrated Application after the App it follows, inert", () => {
    renderAt(
      "/",
      <IsolatedLayout
        slug="worker"
        sidebarOpen={false}
        user={user}
        // A stand-in's slug, which `UnmigratedSlug` doesn't know.
        visibleApps={["worker", "account", "pensions" as UnmigratedSlug]}
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Pensions", "Account", "Payroll"]);
    for (const name of ["Pensions", "Payroll"]) {
      const entry = within(nav).getByRole("link", { name });
      expect(entry).toHaveAttribute("aria-disabled", "true");
      expect(entry).not.toHaveAttribute("href");
      expect(entry).not.toHaveAttribute("title");
    }
  });

  it("leaves out a gated App or Unmigrated Application the User doesn't see", () => {
    renderAt(
      "/",
      <IsolatedLayout
        slug="worker"
        sidebarOpen={false}
        user={user}
        visibleApps={["worker", "account"]}
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account", "Payroll"]);
  });

  it("shows only the entries that aren't gated, with a retry, while FGA is unavailable", () => {
    renderAt(
      "/",
      <IsolatedLayout
        slug="settings"
        sidebarOpen={false}
        user={user}
        visibleApps="unavailable"
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Payroll"]);
    expect(
      within(nav).getByRole("button", { name: /Try again/ }),
    ).toBeInTheDocument();
  });

  it("has the theme toggle in its Shell header, showing the chosen theme", () => {
    renderAt(
      "/",
      <IsolatedLayout
        slug="worker"
        sidebarOpen={false}
        user={user}
        visibleApps={[]}
        theme="dark"
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );

    expect(
      within(screen.getByRole("banner")).getByRole("button", {
        name: /^Switch to (dark|light) theme$/,
      }),
    ).toBeInTheDocument();
  });
});

describe("ChromeInIsolation", () => {
  it("in Isolation, puts the page inside the navigation and Shell header", () => {
    renderAt(
      "/",
      <ChromeInIsolation
        slug="worker"
        isolation={{ user, visibleApps: [], sidebarOpen: true }}
      >
        <p>Page content</p>
      </ChromeInIsolation>,
    );

    expect(
      screen.getByRole("navigation", { name: "Apps" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("Ada Lovelace"),
    ).toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("in Isolation, shows the suite's Planned Maintenance and the App's own above the page", () => {
    renderAt(
      "/",
      <ChromeInIsolation
        slug="worker"
        isolation={{
          user,
          visibleApps: [],
          sidebarOpen: true,
          planned: {
            suite: {
              at: "2030-06-01T18:00:00Z",
              until: "2030-06-01T20:00:00Z",
              message: "Upgrading Aurora.",
            },
            app: { at: "2030-05-01T09:00:00Z" },
            now: Date.parse("2030-05-01T08:00:00Z"),
          },
        }}
      >
        <p>Page content</p>
      </ChromeInIsolation>,
    );

    expect(
      screen.getByText(
        /^Pock will be under maintenance from .* until .*\. Upgrading Aurora\.$/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Worker will be under maintenance from .*\.$/),
    ).toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("in Isolation, shows no banner when nothing is planned", () => {
    renderAt(
      "/",
      <ChromeInIsolation
        slug="worker"
        isolation={{ user, visibleApps: [], sidebarOpen: true }}
      >
        <p>Page content</p>
      </ChromeInIsolation>,
    );

    expect(
      screen.queryByText(/will be under maintenance/),
    ).not.toBeInTheDocument();
  });

  it("under the Shell, shows just the page", () => {
    renderAt(
      "/",
      <ChromeInIsolation slug="worker" isolation={undefined}>
        <p>Page content</p>
      </ChromeInIsolation>,
    );

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });
});

describe("ChromeInIsolation, with Impersonation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const bob = { id: "2", name: "Bob Dylan", email: "bob@example.com" };

  /**
   * The form in the Shell header posting to `action`, if there is one. Hidden
   * from the accessibility tree while a menu or dialog is open.
   */
  function formFor(action: string) {
    return [
      ...screen
        .getByRole("banner", { hidden: true })
        .querySelectorAll<HTMLFormElement>("form"),
    ].find((form) => form.getAttribute("action") === action);
  }

  it("offers Sign in as…, listing the Users, and starts one with a top-level form post", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          users: [
            { email: bob.email, name: bob.name, choosable: true },
            {
              email: "nobody@example.com",
              choosable: false,
              reason: "not in the dev tenant",
            },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    renderAt(
      "/jobs",
      <ChromeInIsolation
        slug="worker"
        isolation={{
          user: ada,
          visibleApps: [],
          sidebarOpen: true,
          impersonation: { offered: true },
        }}
      >
        <p>Page content</p>
      </ChromeInIsolation>,
    );

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Sign in as…" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Sign in as…" });
    const choose = await within(dialog).findByRole("button", {
      name: /Bob Dylan/,
    });
    const start = formFor("/auth/impersonation");
    expect(start).toHaveAttribute("method", "post");
    expect(start).toHaveAttribute("target", "_top");
    expect((choose as HTMLButtonElement).form).toBe(start);
    expect(
      within(dialog).getByRole("button", { name: /nobody@example.com/ }),
    ).toBeDisabled();
  });

  it("reads 'Ada signed in as Bob' while impersonating, with an inert Settings and Switch back to Ada", async () => {
    const user = userEvent.setup();
    renderAt(
      "/jobs",
      <ChromeInIsolation
        slug="worker"
        isolation={{
          user: bob,
          visibleApps: [],
          sidebarOpen: true,
          impersonation: { offered: false, impersonator: ada },
        }}
      >
        <p>Page content</p>
      </ChromeInIsolation>,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Ada Lovelace signed in as Bob Dylan",
      }),
    );

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText(bob.email)).toBeInTheDocument();
    const items = within(menu).getAllByRole("menuitem");
    expect(items).toHaveLength(2);
    // Settings isn't running beside an Isolated Worker.
    expect(items[0]).toHaveAccessibleName("Settings");
    expect(items[0]).toHaveAttribute("aria-disabled", "true");
    expect(items[1]).toHaveAccessibleName("Switch back to Ada Lovelace");
    expect((items[1] as HTMLButtonElement).form).toBe(
      formFor("/auth/impersonation/end"),
    );
    expect(formFor("/auth/logout")).toBeUndefined();
  });
});
