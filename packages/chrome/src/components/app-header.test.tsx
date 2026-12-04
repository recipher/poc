import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { SidebarProvider } from "@poc/ui/components/sidebar";

import { AppHeader } from "./app-header";

const ada = { id: "auth0|ada", name: "Ada Lovelace", email: "ada@example.com" };

function renderHeader() {
  const header = (
    <SidebarProvider>
      <AppHeader user={ada} />
    </SidebarProvider>
  );
  const router = createMemoryRouter([{ path: "*", element: header }]);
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

describe("the User menu, where the package can't sign out", () => {
  function renderWithoutSignOut() {
    const header = (
      <SidebarProvider>
        <AppHeader user={ada} canSignOut={false} />
      </SidebarProvider>
    );
    const router = createMemoryRouter([{ path: "*", element: header }]);
    render(<RouterProvider router={router} />);
  }

  it("has no sign-out form", () => {
    renderWithoutSignOut();

    expect(screen.getByRole("banner").querySelector("form")).toBeNull();
  });

  it("still shows the name and email in the menu, without Sign out", async () => {
    const user = userEvent.setup();
    renderWithoutSignOut();

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("ada@example.com")).toBeInTheDocument();
    expect(within(menu).queryByText("Sign out")).toBeNull();
  });

  it("still shows the name and email in the sheet, without Sign out", async () => {
    const user = userEvent.setup();
    renderWithoutSignOut();

    await user.click(
      screen.getByRole("button", { name: "Account: Ada Lovelace" }),
    );

    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("ada@example.com")).toBeInTheDocument();
    expect(within(sheet).queryByText("Sign out")).toBeNull();
  });
});
