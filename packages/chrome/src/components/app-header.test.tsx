import { MoonIcon, SunIcon } from "@heroicons/react/20/solid";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { SidebarProvider } from "@poc/ui/components/sidebar";

import type { Theme } from "../theme";
import { AppHeader } from "./app-header";

const ada = { id: "auth0|ada", name: "Ada Lovelace", email: "ada@example.com" };

function header(theme?: Theme) {
  return (
    <SidebarProvider>
      <AppHeader user={ada} theme={theme} />
    </SidebarProvider>
  );
}

function renderHeader() {
  const router = createMemoryRouter([{ path: "*", element: header() }]);
  render(<RouterProvider router={router} />);
  const form = screen
    .getByRole("banner")
    .querySelector<HTMLFormElement>("form");
  if (!form) throw new Error("no sign-out form in the header");
  return { form };
}

describe("the User menu", () => {
  it("sits in the header as one form that signs out of the whole window", () => {
    const { form } = renderHeader();

    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/auth/logout");
    expect(form).toHaveAttribute("target", "_top");
  });

  it("shows the name, and opens a menu with the email and Sign out on large screens", async () => {
    const user = userEvent.setup();
    const { form } = renderHeader();

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("ada@example.com")).toBeInTheDocument();
    const signOut = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOut).toHaveAttribute("type", "submit");
    expect((signOut as HTMLButtonElement).form).toBe(form);
  });

  it("opens a sheet with the name, email and Sign out from the Account button on small screens", async () => {
    const user = userEvent.setup();
    const { form } = renderHeader();

    await user.click(
      screen.getByRole("button", { name: "Account: Ada Lovelace" }),
    );

    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByRole("heading", { name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("ada@example.com")).toBeInTheDocument();
    const signOut = within(sheet).getByRole("button", { name: "Sign out" });
    expect(signOut).toHaveAttribute("type", "submit");
    expect((signOut as HTMLButtonElement).form).toBe(form);
  });
});

describe("the theme toggle", () => {
  const html = document.documentElement;

  afterEach(() => {
    document.cookie = "theme=; Max-Age=0; Path=/";
    html.className = "";
    html.style.colorScheme = "";
  });

  /** The markup of a Heroicon, to tell which one the toggle shows. */
  function icon(Icon: typeof SunIcon) {
    return renderToString(<Icon className="size-5" />);
  }

  it("shows a moon in light mode, offering to switch to dark", () => {
    renderHeader();

    const toggle = screen.getByRole("button", { name: "Switch to dark theme" });
    expect(toggle.innerHTML).toContain(icon(MoonIcon));
  });

  it("switches to dark and back, storing each choice in the cookie", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );

    expect(html).toHaveClass("dark");
    expect(html.style.colorScheme).toBe("dark");
    expect(document.cookie).toContain("theme=dark");
    const toggle = screen.getByRole("button", {
      name: "Switch to light theme",
    });
    expect(toggle.innerHTML).toContain(icon(SunIcon));

    await user.click(toggle);

    expect(html).not.toHaveClass("dark");
    expect(html.style.colorScheme).toBe("light");
    expect(document.cookie).toContain("theme=light");
    expect(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    ).toBeInTheDocument();
  });

  it("says what it does in a tooltip", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.hover(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );

    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Switch to dark theme",
    );
  });

  it("renders the icon of the theme it switches to on the server", () => {
    const router = createMemoryRouter([{ path: "*", element: header("dark") }]);
    const markup = renderToString(<RouterProvider router={router} />);

    expect(markup).toContain('aria-label="Switch to light theme"');
    expect(markup).toContain(icon(SunIcon));
  });
});
