import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import {
  ChromeInIsolation,
  IsolatedLayout,
  isolationData,
} from "./isolated-layout";

const user = {
  id: "1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: [],
};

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
        roles={["administrator"]}
      >
        <p>Page content</p>
      </IsolatedLayout>,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });

    const own = within(nav).getByRole("link", { name: "Worker" });
    expect(own).toHaveAttribute("href", "/");
    expect(own).toHaveAttribute("aria-current", "page");
    for (const name of ["Home", "Account", "Admin"]) {
      expect(within(nav).getByRole("link", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("leaves out an app whose role the User doesn't have", () => {
    renderAt(
      "/",
      <IsolatedLayout slug="worker" sidebarOpen={false} user={user} roles={[]}>
        <p>Page content</p>
      </IsolatedLayout>,
    );
    const nav = screen.getByRole("navigation", { name: "Apps" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account"]);
  });

  it("has the theme toggle in its header, showing the chosen theme", () => {
    renderAt(
      "/",
      <IsolatedLayout
        slug="worker"
        sidebarOpen={false}
        user={user}
        roles={[]}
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
  it("in Isolation, puts the page inside the navigation and header", () => {
    renderAt(
      "/",
      <ChromeInIsolation
        slug="worker"
        isolation={{ user, roles: [], sidebarOpen: true }}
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

describe("isolationData", () => {
  it("reads the sidebar's saved mode and the chosen theme from the request's cookie", () => {
    const request = new Request("https://worker.example/", {
      headers: { Cookie: "sidebar_state=true; theme=dark" },
    });

    expect(isolationData(request, user)).toEqual({
      user,
      roles: [],
      sidebarOpen: true,
      theme: "dark",
    });
  });

  it("hands on the User's roles, for leaving out apps", () => {
    const request = new Request("https://worker.example/");

    expect(
      isolationData(request, { ...user, roles: ["administrator"] }).roles,
    ).toEqual(["administrator"]);
  });

  it("has no theme when none is chosen", () => {
    const request = new Request("https://worker.example/");

    expect(isolationData(request, user)).toEqual({
      user,
      roles: [],
      sidebarOpen: false,
      theme: undefined,
    });
  });
});
