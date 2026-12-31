import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Country } from "../lib/countries";
import { RegionSelect, regionField } from "./region-select";

const submitted = () =>
  new FormData(screen.getByRole<HTMLFormElement>("form")).get("region");

const field = (country: Country | undefined, defaultValue?: string | null) => (
  <form aria-label="Account">
    <RegionSelect
      name="region"
      aria-label="Region"
      country={country}
      defaultValue={defaultValue}
    />
  </form>
);

const trigger = () => screen.getByRole("combobox", { name: "Region" });

describe("RegionSelect", () => {
  it("shows and submits the chosen Region by its code", () => {
    render(field("GB", "GB-SCT"));

    expect(trigger()).toHaveTextContent(/^Scotland$/);
    expect(submitted()).toBe("GB-SCT");
  });

  it("offers the country's Regions by name, after “No …” in its word", async () => {
    render(field("GB"));

    expect(trigger()).toHaveTextContent("No nation");
    expect(submitted()).toBe("");
    fireEvent.click(trigger());
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "No nation",
      "England",
      "Northern Ireland",
      "Scotland",
      "Wales",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Wales" }));
    expect(submitted()).toBe("GB-WLS");
  });

  it("is disabled until a country is chosen", () => {
    render(field(undefined));

    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveTextContent(/^No Region$/);
    expect(submitted()).toBe("");
  });

  it("is disabled for a country without Regions", () => {
    render(field("AQ"));

    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveTextContent(/^No Region$/);
  });

  it("clears its choice when the country changes", () => {
    const { rerender } = render(field("GB", "GB-SCT"));

    rerender(field("US", "GB-SCT"));

    expect(trigger()).toHaveTextContent("No state");
    expect(submitted()).toBe("");
  });

  it("ignores a Region that isn't the country's", () => {
    render(field("US", "GB-SCT"));

    expect(submitted()).toBe("");
  });
});

describe("regionField", () => {
  it("labels the field with the country's word, as optional", () => {
    expect(regionField("US").label).toBe("State (optional)");
    expect(regionField("US").hint).toBeUndefined();
  });

  it("asks for a country first", () => {
    expect(regionField(undefined)).toEqual({
      label: "Region (optional)",
      hint: "Choose a Country first",
    });
  });

  it("says when a country has none", () => {
    expect(regionField("AQ").hint).toBe("Antarctica has none to choose");
  });
});
