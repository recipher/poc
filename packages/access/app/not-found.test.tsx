import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import NotFound from "./not-found";

it("shows the status page's Not found, with a link home and no top bar", () => {
  render(<NotFound />);

  expect(
    screen.getByRole("heading", { level: 1, name: "Access" }),
  ).toBeVisible();
  expect(screen.getByText("Not found")).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to Access" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByRole("banner")).toBeNull();
});

it("titles the page Not found, as it was before the status page", () => {
  render(<NotFound />);

  expect(document.title).toBe("Not found");
});
