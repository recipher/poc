import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import Home from "./home";

it("is headed Files, and says there are no transfers yet", () => {
  render(<Home />);

  expect(
    screen.getByRole("heading", { level: 1, name: "Files" }),
  ).toBeVisible();
  expect(screen.getByText("No transfers yet.")).toBeVisible();
});
