import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AppLayout } from "./app-layout";

function renderLayout({
  sidebarOpen = false,
  path = "/home",
  shellUrl,
}: {
  sidebarOpen?: boolean;
  path?: string;
  shellUrl?: string;
} = {}) {
  const layout = (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={{ id: "1", name: "Ada Lovelace", email: "ada@example.com" }}
      shellUrl={shellUrl}
    >
      <p>Page content</p>
    </AppLayout>
  );
  const router = createMemoryRouter([{ path: "*", element: layout }], {
    initialEntries: [path],
  });
  const view = render(<RouterProvider router={router} />);
  // The desktop sidebar; small screens show a drawer instead.
  const sidebar = view.container.querySelector<HTMLElement>(
    '[data-slot="sidebar"]',
  );
  return { sidebar };
}

describe("AppLayout", () => {
  it("shows the app name, user and page content", () => {
    renderLayout();

    const header = screen.getByRole("banner");
    expect(within(header).getByText("POC")).toBeInTheDocument();
    expect(within(header).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("starts in the mode saved in the cookie", () => {
    expect(renderLayout().sidebar).toHaveAttribute("data-state", "collapsed");
  });

  it("starts in full mode when that was saved", () => {
    expect(renderLayout({ sidebarOpen: true }).sidebar).toHaveAttribute(
      "data-state",
      "expanded",
    );
  });

  it("switches between minimal and full from the sidebar's menu button", async () => {
    const user = userEvent.setup();
    const { sidebar } = renderLayout();
    if (!sidebar) throw new Error("sidebar not rendered");
    const menuButton = within(sidebar).getByRole("button", {
      name: "Toggle navigation",
    });

    await user.click(menuButton);
    expect(sidebar).toHaveAttribute("data-state", "expanded");
    expect(menuButton).toHaveAttribute("aria-expanded", "true");

    await user.click(menuButton);
    expect(sidebar).toHaveAttribute("data-state", "collapsed");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
  });

  it("links each app to its path in the shell", () => {
    renderLayout();

    const nav = screen.getByRole("navigation", { name: "Apps" });
    const links = within(nav).getAllByRole("link");
    expect(
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Home", "/home"],
      ["Worker", "/worker"],
      ["Account", "/account"],
    ]);
  });

  it("links each app out to its Shell URL when framed by a bridge", () => {
    renderLayout({ path: "/worker", shellUrl: "https://platform.example" });

    const nav = screen.getByRole("navigation", { name: "Apps" });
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
    ]);
    expect(within(nav).getByRole("link", { name: "Worker" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("marks the app being shown as current, including deeper paths", () => {
    renderLayout({ path: "/worker/jobs/42" });

    const nav = screen.getByRole("navigation", { name: "Apps" });
    const worker = within(nav).getByRole("link", { name: "Worker" });
    expect(worker).toHaveAttribute("aria-current", "page");
    expect(worker).toHaveAttribute("data-active", "true");
    for (const name of ["Home", "Account"]) {
      const link = within(nav).getByRole("link", { name });
      expect(link).not.toHaveAttribute("aria-current");
      expect(link).not.toHaveAttribute("data-active", "true");
    }
  });

  it("moves the current app when a nav link is clicked", async () => {
    const user = userEvent.setup();
    renderLayout();
    const nav = screen.getByRole("navigation", { name: "Apps" });

    await user.click(within(nav).getByRole("link", { name: "Account" }));

    expect(within(nav).getByRole("link", { name: "Account" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  describe("on small screens", () => {
    const width = window.innerWidth;
    beforeEach(() => {
      window.innerWidth = 500;
    });
    afterEach(() => {
      window.innerWidth = width;
    });

    it("closes the sidebar when an app is chosen", async () => {
      const user = userEvent.setup();
      renderLayout();

      await user.click(
        screen.getByRole("button", { name: "Toggle navigation" }),
      );
      const drawer = await screen.findByRole("dialog");
      await user.click(within(drawer).getByRole("link", { name: "Account" }));

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });
});
