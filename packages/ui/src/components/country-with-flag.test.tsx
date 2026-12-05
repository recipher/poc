import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CountryWithFlag } from "./country-with-flag";

describe("CountryWithFlag", () => {
  it("names the country, with its flag beside the name for decoration", async () => {
    const { container } = render(<CountryWithFlag country="FR" />);

    expect(container).toHaveTextContent(/^France$/);
    await waitFor(() => {
      expect(container.querySelector("svg path")).not.toBeNull();
    });
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("keeps the flag's size when the name wraps", () => {
    const { container } = render(<CountryWithFlag country="GB" />);

    expect(container.querySelector("svg")).toHaveClass("shrink-0");
  });
});
