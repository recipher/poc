import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";

import { SidebarProvider } from "@poc/ui/components/sidebar";

import { ShellHeader, type LiveAssistant } from "./shell-header";

const ada = { id: "auth0|ada", name: "Ada Lovelace", email: "ada@example.com" };

function renderHeader(assistant?: LiveAssistant) {
  const router = createMemoryRouter([
    {
      path: "*",
      element: (
        <SidebarProvider>
          <ShellHeader user={ada} assistant={assistant} />
        </SidebarProvider>
      ),
    },
  ]);
  render(<RouterProvider router={router} />);
}

it("draws the Assistant's button between the theme toggle and the bell, disabled without an Assistant, as in Isolation", () => {
  renderHeader();

  const button = screen.getByRole("button", { name: "Assistant" });
  expect(button).toBeDisabled();
  const buttons = screen.getAllByRole("button");
  const index = buttons.indexOf(button);
  expect(buttons[index - 1]).toHaveAccessibleName(/Switch to/);
  expect(buttons[index + 1]).toHaveAccessibleName("Notifications");
});

it("toggles the panel, and shows as pressed while it's open", async () => {
  const user = userEvent.setup();
  const onToggle = vi.fn();
  renderHeader({ open: false, onToggle });

  const button = screen.getByRole("button", { name: "Assistant" });
  expect(button).toHaveAttribute("aria-pressed", "false");
  await user.click(button);
  expect(onToggle).toHaveBeenCalledOnce();
});

it("shows a pulsing dot while a reply streams with the panel not open", () => {
  renderHeader({ open: false, replying: true, onToggle: () => {} });

  expect(
    screen.getByRole("button", { name: "Assistant" }),
  ).toHaveAccessibleDescription("The Assistant is replying");
  expect(screen.getByTestId("assistant-replying")).toHaveClass("animate-pulse");
});

it("shows no dot while the panel is open", () => {
  renderHeader({ open: true, replying: true, onToggle: () => {} });

  expect(screen.queryByTestId("assistant-replying")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Assistant" }),
  ).not.toHaveAccessibleDescription();
});

it("shows no dot while nothing is replying", () => {
  renderHeader({ open: false, replying: false, onToggle: () => {} });

  expect(screen.queryByTestId("assistant-replying")).not.toBeInTheDocument();
});

it("shows as pressed while the panel is open", () => {
  renderHeader({ open: true, onToggle: () => {} });

  expect(screen.getByRole("button", { name: "Assistant" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
