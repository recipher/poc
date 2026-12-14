import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import GlobalError from "./global-error";

it("shows the status page's Something went wrong as a whole document, with the top bar", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  // A whole document: its own <html> and <body>, so rendered into the document.
  render(<GlobalError error={new Error("Boom")} />, { container: document });
  // Of the document's inline script, which Next renders only on the server.
  expect(error).toHaveBeenCalledWith(
    expect.stringMatching(/^Encountered a script tag/),
  );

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
