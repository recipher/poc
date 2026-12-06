import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { ImpersonationState } from "@poc/chrome/components/app-layout";

import { ShellLayout } from "./shell-layout";

function renderLayout({
  path = "/home",
  shellUrl,
  roles = ["administrator"],
  impersonation,
}: {
  path?: string;
  shellUrl?: string;
  roles?: string[];
  impersonation?: ImpersonationState;
} = {}) {
  const layout = (
    <ShellLayout
      sidebarOpen={false}
      user={{
        id: "1",
        name: "Ada Lovelace",
        email: "ada@example.com",
        roles,
      }}
      impersonation={impersonation}
      shellUrl={shellUrl}
    >
      <p>Page content</p>
    </ShellLayout>
  );
  const router = createMemoryRouter([{ path: "*", element: layout }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return screen.getByRole("navigation", { name: "Apps" });
}

describe("ShellLayout", () => {
  it("shows the page inside the navigation and header", () => {
    renderLayout();

    const header = screen.getByRole("banner");
    expect(within(header).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("links each app to its path in the shell", () => {
    const nav = renderLayout();

    const links = within(nav).getAllByRole("link");
    expect(
      links.map((link) => [
        link.textContent,
        link.getAttribute("href"),
        link.getAttribute("target"),
      ]),
    ).toEqual([
      ["Home", "/home", null],
      ["Worker", "/worker", null],
      ["Account", "/account", null],
      ["Access", "/access", null],
      ["Service", "/service", null],
    ]);
  });

  it("leaves out Access and Service for a User who isn't an Administrator", () => {
    const nav = renderLayout({ roles: [] });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account"]);
  });

  it("shows the Impersonated User's navigation, and who is impersonating them", () => {
    const nav = renderLayout({
      roles: [],
      impersonation: {
        offered: false,
        impersonator: { id: "2", name: "Alice", email: "alice@example.com" },
      },
    });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account"]);
    expect(
      within(screen.getByRole("banner")).getByRole("button", {
        name: "Alice signed in as Ada Lovelace",
      }),
    ).toBeInTheDocument();
  });

  it("links each app out to its Shell URL when framed by a bridge", () => {
    const nav = renderLayout({
      path: "/worker",
      shellUrl: "https://platform.example",
    });

    const links = within(nav).getAllByRole("link");
    expect(
      links.map((link) => [
        link.textContent,
        link.getAttribute("href"),
        link.getAttribute("target"),
      ]),
    ).toEqual([
      ["Home", "https://platform.example/home", "_top"],
      ["Worker", "https://platform.example/worker", "_top"],
      ["Account", "https://platform.example/account", "_top"],
      ["Access", "https://platform.example/access", "_top"],
      ["Service", "https://platform.example/service", "_top"],
    ]);
    expect(within(nav).getByRole("link", { name: "Worker" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("marks the app being shown as current, including deeper paths", () => {
    const nav = renderLayout({ path: "/worker/jobs/42" });

    const worker = within(nav).getByRole("link", { name: "Worker" });
    expect(worker).toHaveAttribute("aria-current", "page");
    for (const name of ["Home", "Account"]) {
      expect(within(nav).getByRole("link", { name })).not.toHaveAttribute(
        "aria-current",
      );
    }
  });

  it("links in place with NavLinks, active while the route is under them", () => {
    const nav = renderLayout({ path: "/worker/jobs/42" });

    expect(within(nav).getByRole("link", { name: "Worker" })).toHaveClass(
      "active",
    );
    for (const name of ["Home", "Account"]) {
      expect(within(nav).getByRole("link", { name })).not.toHaveClass("active");
    }
  });

  it("marks no app as current outside the apps", () => {
    const nav = renderLayout({ path: "/" });

    for (const link of within(nav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("moves the current app when a nav link is clicked", async () => {
    const user = userEvent.setup();
    const nav = renderLayout();

    await user.click(within(nav).getByRole("link", { name: "Account" }));

    expect(within(nav).getByRole("link", { name: "Account" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
