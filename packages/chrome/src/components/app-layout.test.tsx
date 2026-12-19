import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryRouter,
  Link,
  NavLink,
  RouterProvider,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AppSlug, VisibleApps } from "../apps";
import { type AppLinks, AppLayout, type UnmigratedEntry } from "./app-layout";

/** Every gated App, as an Administrator sees them. */
const everyApp: VisibleApps = [
  "worker",
  "account",
  "holidays",
  "access",
  "service",
];

/** What an Account Owner sees. */
const ownersApps: VisibleApps = ["worker", "account"];

const routerLinks: AppLinks = {
  home: { to: "/home" },
  worker: { to: "/worker" },
  account: { to: "/account" },
  holidays: { to: "/holidays" },
  access: { to: "/access" },
  service: { to: "/service" },
  inbox: { to: "/inbox" },
};

function renderLayout({
  path = "/",
  sidebarOpen = false,
  current,
  links = routerLinks,
  visibleApps = everyApp,
  onRetry,
  maintenance,
  planned,
  unmigrated,
}: {
  path?: string;
  sidebarOpen?: boolean;
  current?: AppSlug;
  links?: AppLinks;
  visibleApps?: VisibleApps;
  onRetry?: () => void;
  maintenance?: readonly string[];
  planned?: readonly string[];
  unmigrated?: readonly UnmigratedEntry[];
} = {}) {
  const layout = (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={{ id: "1", name: "Ada Lovelace", email: "ada@example.com" }}
      visibleApps={visibleApps}
      onRetry={onRetry}
      maintenance={maintenance}
      planned={planned}
      unmigrated={unmigrated}
      current={current}
      links={links}
      router={{ Link, NavLink }}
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
  return { sidebar, router };
}

/** The desktop sidebar's navigation. */
function appsNav() {
  return screen.getByRole("navigation", { name: "Apps" });
}

/** The sidebar's footer, pinned to its bottom. */
function footerOf(sidebar: HTMLElement) {
  const footer = sidebar.querySelector<HTMLElement>(
    '[data-slot="sidebar-footer"]',
  );
  if (!footer) throw new Error("sidebar footer not rendered");
  return footer;
}

/** The sidebar's main list of Apps, above its footer. */
function mainListOf(sidebar: HTMLElement) {
  const content = sidebar.querySelector<HTMLElement>(
    '[data-slot="sidebar-content"]',
  );
  if (!content) throw new Error("sidebar content not rendered");
  return content;
}

describe("AppLayout", () => {
  it("shows the app name, user and page content", () => {
    renderLayout();

    const header = screen.getByRole("banner");
    expect(within(header).getByText("Pock")).toBeInTheDocument();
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

  it("lists the apps in order, each following its router link", async () => {
    const user = userEvent.setup();
    const { router } = renderLayout();
    const nav = appsNav();

    const links = within(nav).getAllByRole("link");
    expect(
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Home", "/home"],
      ["Worker", "/worker"],
      ["Account", "/account"],
      ["Holidays", "/holidays"],
      ["Access", "/access"],
      ["Service", "/service"],
    ]);

    await user.click(within(nav).getByRole("link", { name: "Account" }));
    expect(router.state.location.pathname).toBe("/account");
  });

  it("links an app to an href, in the window its target names", () => {
    renderLayout({
      links: {
        ...routerLinks,
        worker: { href: "https://platform.example/worker", target: "_top" },
      },
    });

    const worker = within(appsNav()).getByRole("link", { name: "Worker" });
    expect(worker).toHaveAttribute("href", "https://platform.example/worker");
    expect(worker).toHaveAttribute("target", "_top");
  });

  it("leaves out a gated app the User doesn't see", () => {
    renderLayout({ visibleApps: ownersApps });

    expect(
      within(appsNav())
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker", "Account"]);
  });

  it("keeps a gated app the User sees", () => {
    renderLayout({ visibleApps: everyApp });

    expect(
      within(appsNav()).getByRole("link", { name: "Access" }),
    ).toHaveAttribute("href", "/access");
  });

  it("shows only Home, with a retry, while FGA is unavailable", async () => {
    let retried = 0;
    renderLayout({ visibleApps: "unavailable", onRetry: () => retried++ });

    expect(
      within(appsNav())
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home"]);
    expect(
      within(appsNav()).getByText("Couldn’t load your Apps"),
    ).toBeInTheDocument();

    await userEvent.click(
      within(appsNav()).getByRole("button", { name: /Try again/ }),
    );
    expect(retried).toBe(1);
  });

  it("offers no retry while FGA answers", () => {
    renderLayout({ visibleApps: [] });

    expect(
      within(appsNav())
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home"]);
    expect(
      within(appsNav()).queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
  });

  it("draws a line between Holidays and the apps above it", () => {
    const { sidebar } = renderLayout();
    if (!sidebar) throw new Error("sidebar not rendered");

    const separator = within(mainListOf(sidebar)).getByRole("separator");
    expect(separator.nextElementSibling).toContainElement(
      within(mainListOf(sidebar)).getByRole("link", { name: "Holidays" }),
    );
    expect(separator.previousElementSibling).toContainElement(
      within(mainListOf(sidebar)).getByRole("link", { name: "Account" }),
    );
  });

  it("lists Access below the line, after Holidays", () => {
    const { sidebar } = renderLayout({ visibleApps: everyApp });
    if (!sidebar) throw new Error("sidebar not rendered");

    const separators = within(mainListOf(sidebar)).getAllByRole("separator");
    expect(separators).toHaveLength(1);
    expect(
      separators[0].nextElementSibling?.nextElementSibling,
    ).toContainElement(
      within(mainListOf(sidebar)).getByRole("link", { name: "Access" }),
    );
  });

  it("draws no line when Holidays and Access are left out", () => {
    const { sidebar } = renderLayout({ visibleApps: ownersApps });
    if (!sidebar) throw new Error("sidebar not rendered");

    expect(
      within(mainListOf(sidebar)).queryByRole("separator"),
    ).not.toBeInTheDocument();
  });

  it("pins a footer app to the bottom of the sidebar, inside the Apps navigation", () => {
    const { sidebar } = renderLayout();
    if (!sidebar) throw new Error("sidebar not rendered");
    const footer = footerOf(sidebar);

    expect(
      within(footer)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([["Service", "/service"]]);
    expect(
      within(mainListOf(sidebar)).queryByRole("link", { name: "Service" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Apps" })).toHaveLength(1);
    expect(appsNav()).toContainElement(footer);
  });

  it("shows a footer app as just its icon while the sidebar is collapsed, as it does the main list's", () => {
    const { sidebar } = renderLayout({ sidebarOpen: false });
    if (!sidebar) throw new Error("sidebar not rendered");
    // Collapsed to icons. jsdom doesn't lay out, so the label being clipped by
    // the icon-sized entry is checked as the footer entry collapsing exactly
    // as a main-list entry does.
    expect(sidebar).toHaveAttribute("data-collapsible", "icon");

    const service = within(footerOf(sidebar)).getByRole("link", {
      name: "Service",
    });
    const home = within(mainListOf(sidebar)).getByRole("link", {
      name: "Home",
    });
    expect(service.querySelector("svg")).toBeInTheDocument();
    expect(service).toHaveAttribute("data-sidebar", "menu-button");
    expect(service.className).toBe(home.className);
  });

  it("leaves out a footer app the User doesn't see", () => {
    const { sidebar } = renderLayout({ visibleApps: ownersApps });
    if (!sidebar) throw new Error("sidebar not rendered");

    expect(
      within(appsNav()).queryByRole("link", { name: "Service" }),
    ).not.toBeInTheDocument();
    expect(
      sidebar.querySelector('[data-slot="sidebar-footer"]'),
    ).not.toBeInTheDocument();
  });

  it("marks a footer app as current, active while the route is under it", () => {
    const { sidebar } = renderLayout({
      path: "/service/anything",
      current: "service",
    });
    if (!sidebar) throw new Error("sidebar not rendered");

    const service = within(footerOf(sidebar)).getByRole("link", {
      name: "Service",
    });
    expect(service).toHaveAttribute("aria-current", "page");
    expect(service).toHaveAttribute("data-active", "true");
    expect(service).toHaveClass("active");
    expect(
      within(mainListOf(sidebar)).getByRole("link", { name: "Home" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("marks a footer app with an href as current when it's the current app", () => {
    const { sidebar } = renderLayout({
      current: "service",
      links: { service: { href: "/" } },
    });
    if (!sidebar) throw new Error("sidebar not rendered");

    const service = within(footerOf(sidebar)).getByRole("link", {
      name: "Service",
    });
    expect(service).toHaveAttribute("href", "/");
    expect(service).toHaveAttribute("aria-current", "page");
  });

  it("shows a footer app with no link as an inert entry", async () => {
    const user = userEvent.setup();
    const { sidebar } = renderLayout({
      current: "worker",
      links: { worker: { href: "/" } },
    });
    if (!sidebar) throw new Error("sidebar not rendered");

    const service = within(footerOf(sidebar)).getByRole("link", {
      name: "Service",
    });
    expect(service).not.toHaveAttribute("href");
    expect(service).toHaveAttribute("aria-disabled", "true");
    expect(service).not.toHaveAttribute("aria-current");

    expect(service).not.toHaveAttribute("tabindex");

    await user.hover(service);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("marks only the current app as current", () => {
    renderLayout({ path: "/worker/jobs/42", current: "worker" });
    const nav = appsNav();

    const worker = within(nav).getByRole("link", { name: "Worker" });
    expect(worker).toHaveAttribute("aria-current", "page");
    expect(worker).toHaveAttribute("data-active", "true");
    for (const name of ["Home", "Account"]) {
      const link = within(nav).getByRole("link", { name });
      expect(link).not.toHaveAttribute("aria-current");
      expect(link).not.toHaveAttribute("data-active", "true");
    }
  });

  it("makes a router link a NavLink, active while the route is under it", async () => {
    const user = userEvent.setup();
    renderLayout({ path: "/worker/jobs/42", current: "worker" });
    const nav = appsNav();

    expect(within(nav).getByRole("link", { name: "Worker" })).toHaveClass(
      "active",
    );
    expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveClass(
      "active",
    );

    await user.click(within(nav).getByRole("link", { name: "Home" }));
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveClass(
      "active",
    );
  });

  it("leaves the Inbox, reached from the Shell header, out of the sidebar", () => {
    renderLayout({ visibleApps: ownersApps });

    expect(
      within(appsNav()).queryByRole("link", { name: "Inbox" }),
    ).not.toBeInTheDocument();
  });

  it("marks nothing in the sidebar as current while the Inbox is", () => {
    renderLayout({ path: "/inbox", current: "inbox" });

    for (const link of within(appsNav()).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
      expect(link).not.toHaveAttribute("data-active", "true");
    }
  });

  it("marks no app as current when none is", () => {
    renderLayout();

    for (const link of within(appsNav()).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("shows an app with no link as an inert entry beside the current one", async () => {
    const user = userEvent.setup();
    renderLayout({ current: "worker", links: { worker: { href: "/" } } });
    const nav = appsNav();

    const worker = within(nav).getByRole("link", { name: "Worker" });
    expect(worker).toHaveAttribute("href", "/");
    expect(worker).toHaveAttribute("aria-current", "page");
    expect(worker).not.toHaveAttribute("aria-disabled");

    for (const name of ["Home", "Account"]) {
      const entry = within(nav).getByRole("link", { name });
      expect(entry).not.toHaveAttribute("href");
      expect(entry).toHaveAttribute("aria-disabled", "true");
      expect(entry).not.toHaveAttribute("aria-current");
      expect(entry).not.toHaveAttribute("tabindex");

      await user.hover(entry);
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    }
  });

  it("marks each App under Maintenance, which still leads to it", () => {
    renderLayout({ maintenance: ["worker", "service"] });
    const nav = appsNav();

    const worker = within(nav).getByRole("link", {
      name: "Worker (under maintenance)",
    });
    expect(worker).toHaveAttribute("href", "/worker");
    expect(worker).toHaveAttribute("title", "Under maintenance");
    expect(
      within(nav).getByRole("link", { name: "Service (under maintenance)" }),
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("link", { name: "Account" }),
    ).not.toHaveAttribute("title");
  });

  it("marks each App with Planned Maintenance, which still leads to it", () => {
    renderLayout({ planned: ["worker"] });
    const nav = appsNav();

    const worker = within(nav).getByRole("link", {
      name: "Worker (maintenance planned)",
    });
    expect(worker).toHaveAttribute("href", "/worker");
    expect(worker).toHaveAttribute("title", "Maintenance planned");
    expect(
      within(nav).getByRole("link", { name: "Account" }),
    ).not.toHaveAttribute("title");
  });

  it("marks an App under Maintenance as that, not as planned, while its next Planned Maintenance is announced", () => {
    renderLayout({ maintenance: ["worker"], planned: ["worker"] });

    expect(
      within(appsNav()).getByRole("link", {
        name: "Worker (under maintenance)",
      }),
    ).toHaveAttribute("title", "Under maintenance");
  });

  it("leaves Unmigrated Applications unmarked", () => {
    renderLayout({
      maintenance: ["payroll"],
      unmigrated: [
        {
          slug: "payroll",
          label: "Payroll",
          icon: () => null,
          after: "account",
          href: "https://payroll.example",
        },
      ],
    });

    expect(
      within(appsNav()).getByRole("link", { name: "Payroll" }),
    ).not.toHaveAttribute("title", "Under maintenance");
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

    it("closes the sidebar when a footer app is chosen", async () => {
      const user = userEvent.setup();
      const { router } = renderLayout();

      await user.click(
        screen.getByRole("button", { name: "Toggle navigation" }),
      );
      const drawer = await screen.findByRole("dialog");
      const footer = drawer.querySelector<HTMLElement>(
        '[data-slot="sidebar-footer"]',
      );
      if (!footer) throw new Error("drawer footer not rendered");
      await user.click(within(footer).getByRole("link", { name: "Service" }));

      expect(router.state.location.pathname).toBe("/service");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });
});
