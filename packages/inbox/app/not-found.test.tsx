import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import NotFound from "./not-found";

it("says the page could not be found", () => {
  render(<NotFound />);

  expect(screen.getByRole("heading", { name: "404" })).toBeVisible();
  expect(
    screen.getByText("The requested page could not be found."),
  ).toBeVisible();
});
