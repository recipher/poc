import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { AppLayout } from "./app-layout";

function renderLayout({ sidebarOpen = false } = {}) {
  const view = render(
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={{ name: "Ada Lovelace" }}
      appUrls={{
        home: "https://home.example",
        worker: "https://worker.example",
        account: "https://account.example",
      }}
    >
      <p>Page content</p>
    </AppLayout>,
  );
  const sidebar = view.container.querySelector<HTMLElement>(
    '[data-slot="sidebar"]',
  );
  if (!sidebar) throw new Error("sidebar not rendered");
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

  it("lists the apps as inactive items, none of them current", () => {
    renderLayout();

    const nav = screen.getByRole("navigation", { name: "Apps" });
    const items = within(nav).getAllByRole("button");
    expect(items.map((item) => item.textContent)).toEqual([
      "Home",
      "Worker",
      "Account",
    ]);
    for (const item of items) {
      expect(item).not.toHaveAttribute("aria-current");
    }
    expect(within(nav).queryAllByRole("link")).toHaveLength(0);
  });
});
