import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import GlobalError from "./global-error";

it("shows the status page's Something went wrong as a whole document, with the top bar", () => {
  // A whole document: its own <html> and <body>, so rendered into the document.
  render(<GlobalError error={new Error("Boom")} />, { container: document });

  expect(
    screen.getByRole("heading", { level: 1, name: "Access" }),
  ).toBeVisible();
  expect(screen.getByText("Something went wrong")).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to Access" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(screen.getByRole("banner")).toHaveTextContent("Pock");
});
