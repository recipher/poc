import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CountryAndRegion, regionValue } from "./country-and-region";

describe("CountryAndRegion", () => {
  it("names the Region, then its country, after the flag", () => {
    const { container } = render(
      <CountryAndRegion country="GB" region="GB-SCT" />,
    );

    expect(container).toHaveTextContent(/^Scotland, United Kingdom$/);
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("names the country alone when there's no Region", () => {
    const { container } = render(
      <CountryAndRegion country="GB" region={null} />,
    );

    expect(container).toHaveTextContent(/^United Kingdom$/);
  });

  it("names the country alone for a Region that isn't the country's", () => {
    const { container } = render(
      <CountryAndRegion country="US" region="GB-SCT" />,
    );

    expect(container).toHaveTextContent(/^United States$/);
  });
});

describe("regionValue", () => {
  it("names a Region", () => {
    expect(regionValue("DE-BY")).toBe("Bavaria");
  });

  it("shows none, and anything else, raw", () => {
    expect(regionValue(null)).toBe("—");
    expect(regionValue(42)).toBe("42");
  });
});
