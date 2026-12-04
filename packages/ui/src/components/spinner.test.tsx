import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Spinner } from "./spinner";

describe("Spinner", () => {
  it("is decorative, leaving the status and its text to the caller", () => {
    render(
      <div role="status">
        <Spinner />
        Loading…
      </div>,
    );

    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    const spinner = document.querySelector("[data-slot=spinner]");
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(spinner).not.toHaveAttribute("aria-label");
  });
});
