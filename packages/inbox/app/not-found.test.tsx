import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import NotFound from "./not-found";

it("shows the status page's Not found, with a link home and no top bar", () => {
  render(<NotFound />);

  expect(
    screen.getByRole("heading", { level: 1, name: "Inbox" }),
  ).toBeVisible();
  expect(screen.getByText("Not found")).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to Inbox" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByRole("banner")).toBeNull();
});
