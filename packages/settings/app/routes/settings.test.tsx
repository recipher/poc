import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { renderPage } from "../test/render-page";
import { meta } from "./settings";

const tabs = () => screen.getByRole("navigation", { name: "Settings" });

describe("Settings' tabs", () => {
  it("takes a bare `/` (the Shell's `/settings`) to My Information", async () => {
    renderPage("/");

    expect(
      await screen.findByRole("heading", { name: "My Information" }),
    ).toBeVisible();
    expect(screen.getByTestId("at")).toHaveTextContent("/info");
  });

  it("lists My Information, Password and Notifications, each at its own address", async () => {
    renderPage("/info");
    await screen.findByRole("heading", { name: "My Information" });

    expect(
      within(tabs())
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["My Information", "/info"],
      ["Password", "/password"],
      ["Notifications", "/notifications"],
    ]);
  });

  it.each([
    ["/info", "My Information"],
    ["/password", "Password"],
    ["/notifications", "Notifications"],
  ])("marks the tab at %s current, and only it", async (url, label) => {
    renderPage(url);
    await screen.findByRole("heading", { name: label });

    for (const link of within(tabs()).getAllByRole("link")) {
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
      within(tabs()).getByRole("link", { name: "My Information" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("moves between tabs, changing the address", async () => {
    const user = userEvent.setup();
    renderPage("/info");
    await screen.findByRole("heading", { name: "My Information" });

    await user.click(within(tabs()).getByRole("link", { name: "Password" }));

    expect(
      await screen.findByRole("heading", { name: "Password" }),
    ).toBeVisible();
    expect(screen.getByTestId("at")).toHaveTextContent("/password");
    expect(
      within(tabs()).getByRole("link", { name: "Password" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("titles every tab Settings, as the Shell's header shows it", () => {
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
