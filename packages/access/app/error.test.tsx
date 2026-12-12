import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import ErrorPage from "./error";

it("shows the status page's Something went wrong, with Try again and no top bar", () => {
  render(<ErrorPage error={new Error("Boom")} />);

  expect(
    screen.getByRole("heading", { level: 1, name: "Access" }),
  ).toBeVisible();
  expect(screen.getByText("Something went wrong")).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to Access" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(screen.queryByRole("banner")).toBeNull();
});
