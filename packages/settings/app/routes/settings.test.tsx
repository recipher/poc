import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { managementClient } from "../lib/management-client.server";
import { fakeAuth0Tenant } from "../test/auth0";
import { renderPage, tenantDomain } from "../test/render-page";
import { meta } from "./settings";

const sections = () => screen.getByRole("navigation", { name: "Sections" });

describe("Settings' App header", () => {
  it.each(["/info", "/password", "/notifications", "/info/confirm-email"])(
    "opens %s with Settings as the page's one h1, and no tabs of its own",
    async (url) => {
      renderPage(url);
      await screen.findByRole("navigation", { name: "Sections" });

      expect(
        screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
      ).toEqual(["Settings"]);
      expect(screen.getAllByRole("navigation")).toEqual([sections()]);
    },
  );
});

describe("Settings' Sections", () => {
  it("takes a bare `/` (the Shell's `/settings`) to My Information", async () => {
    renderPage("/");

    expect(
      await screen.findByRole("heading", { name: "My Information" }),
    ).toBeVisible();
    expect(screen.getByTestId("at")).toHaveTextContent("/info");
  });

  it("lists My Information, Password, Notifications and Connections, each at its own address", async () => {
    renderPage("/info");
    await screen.findByRole("heading", { name: "My Information" });

    expect(
      within(sections())
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["My Information", "/info"],
      ["Password", "/password"],
      ["Notifications", "/notifications"],
      ["Connections", "/connections"],
    ]);
  });

  it.each([
    ["/info", "My Information"],
    ["/password", "Password"],
    ["/notifications", "Notifications"],
  ])("marks the Section at %s current, and only it", async (url, label) => {
    renderPage(url);
    await screen.findByRole("heading", { name: label });

    for (const link of within(sections()).getAllByRole("link")) {
      if (link.textContent === label) {
        expect(link).toHaveAttribute("aria-current", "page");
      } else {
        expect(link).not.toHaveAttribute("aria-current");
      }
    }
  });

  it("keeps My Information marked on its own pages, such as an Email change's confirmation", async () => {
    renderPage("/info/confirm-email?token=unknown");
    await screen.findByRole("heading", { name: "Email change" });

    expect(
      within(sections()).getByRole("link", { name: "My Information" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("keeps a Section marked with a trailing slash", async () => {
    renderPage("/password/");
    await screen.findByRole("heading", { name: "Password" });

    expect(
      within(sections()).getByRole("link", { name: "Password" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("moves between Sections, changing the address", async () => {
    const user = userEvent.setup();
    renderPage("/info");
    await screen.findByRole("heading", { name: "My Information" });

    await user.click(
      within(sections()).getByRole("link", { name: "Password" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Password" }),
    ).toBeVisible();
    expect(screen.getByTestId("at")).toHaveTextContent("/password");
    expect(
      within(sections()).getByRole("link", { name: "Password" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("marks the next Section at once, keeping the old page until it loads", async () => {
    const tenant = fakeAuth0Tenant({ domain: tenantDomain });
    const held = tenant.holdNext("GET");
    const user = userEvent.setup();
    renderPage("/info", {
      connectionsSetup: {
        gateway: "https://mcp.example.com/mcp",
        externalAgents: [],
      },
      management: managementClient({
        domain: tenantDomain,
        clientId: "settings-management",
        clientSecret: "secret",
      }),
    });
    await screen.findByRole("heading", { name: "My Information" });

    await user.click(
      within(sections()).getByRole("link", { name: "Connections" }),
    );
    await held.reached;

    expect(
      within(sections()).getByRole("link", { name: "Connections" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("heading", { name: "My Information" }),
    ).toBeVisible();

    held.release();
    expect(
      await screen.findByRole("heading", { name: "Connections" }),
    ).toBeVisible();
  });

  it("titles every tab Settings, as the Shell header shows it", () => {
    expect(meta()).toEqual([{ title: "Settings" }]);
  });
});

describe("My Information", () => {
  it("shows the User's name and email", async () => {
    renderPage("/info");

    const main = await screen.findByRole("region", { name: "My Information" });
    expect(within(main).getByText("Ada Lovelace")).toBeVisible();
    expect(within(main).getByText("ada@example.com")).toBeVisible();
  });
});
