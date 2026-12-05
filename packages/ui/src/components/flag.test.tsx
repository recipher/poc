import { render, screen, waitFor } from "@testing-library/react";
import { renderToReadableStream } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { countries, countryName } from "../lib/countries";
import FlagFR from "../flags/fr";
import { Flag } from "./flag";

describe("Flag", () => {
  it("is an image named for its country", async () => {
    render(<Flag country="FR" />);

    expect(await screen.findByRole("img", { name: "France" })).toBeVisible();
  });

  it("is left out of the accessibility tree when decorative", async () => {
    const { container } = render(<Flag country="DE" decorative />);

    await waitFor(() => {
      expect(container.querySelector("svg path")).not.toBeNull();
    });
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("holds the flag's box, with the caller's className, while loading", async () => {
    const { container } = render(<Flag country="JP" className="h-4 w-auto" />);

    const placeholder = container.querySelector("svg");
    expect(placeholder).toHaveAttribute("viewBox", "0 5 36 26");
    expect(placeholder).toHaveClass("h-4 w-auto", { exact: true });
    expect(placeholder).toBeEmptyDOMElement();

    const flag = await screen.findByRole("img", { name: "Japan" });
    expect(flag).toHaveAttribute("viewBox", "0 5 36 26");
    expect(flag).toHaveClass("h-4 w-auto", { exact: true });
  });

  it("is rendered on the server, not left as a placeholder", async () => {
    const stream = await renderToReadableStream(<Flag country="IT" />);
    await stream.allReady;
    const html = await new Response(stream).text();

    const page = new DOMParser().parseFromString(html, "text/html");
    const flag = page.querySelector('svg[aria-label="Italy"]');
    expect(flag?.querySelector("path")).not.toBeNull();
  });

  it("has a flag for every country", async () => {
    const { container } = render(
      <>
        {countries.map((country) => (
          <Flag key={country} country={country} />
        ))}
      </>,
    );

    await waitFor(
      () => {
        expect(container.querySelectorAll("svg:not(:empty)")).toHaveLength(
          countries.length,
        );
      },
      { timeout: 10_000 },
    );
    for (const country of countries) {
      expect(
        screen.getByRole("img", { name: countryName(country) }).tagName,
      ).toBe("svg");
    }
  });

  it("has components to import directly, which style only as asked", () => {
    const { container } = render(
      <>
        <FlagFR />
        <FlagFR className="size-4" aria-label="France" />
      </>,
    );

    const [plain, styled] = container.querySelectorAll("svg");
    expect(plain).not.toHaveAttribute("class");
    expect(styled).toHaveClass("size-4", { exact: true });
    expect(styled).toHaveAttribute("aria-label", "France");
  });
});
