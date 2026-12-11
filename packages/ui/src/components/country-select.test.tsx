import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CountrySelect } from "./country-select";

/** The value the form would submit for `name`. */
const submitted = (form: HTMLFormElement, name: string) =>
  new FormData(form).get(name);

function renderInForm(defaultValue?: "FR") {
  render(
    <form aria-label="Account">
      <CountrySelect
        name="country"
        aria-label="Country"
        defaultValue={defaultValue}
      />
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form");
}

describe("CountrySelect", () => {
  it("submits the chosen country's code, showing its name", () => {
    const form = renderInForm("FR");

    expect(screen.getByRole("combobox", { name: "Country" })).toHaveTextContent(
      /^France$/,
    );
    expect(submitted(form, "country")).toBe("FR");
  });

  it("starts with no country, submitting nothing", () => {
    const form = renderInForm();

    expect(screen.getByRole("combobox", { name: "Country" })).toHaveTextContent(
      "Choose a country",
    );
    expect(submitted(form, "country")).toBe("");
  });

  it("offers every country by name, each with its flag", async () => {
    const form = renderInForm();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Country" }), {
      key: "Enter",
    });

    const listbox = await screen.findByRole("listbox");
    const options = within(listbox).getAllByRole("option");
    expect(options).toHaveLength(249);
    expect(options[0]).toHaveTextContent("Afghanistan");
    expect(options.every((option) => option.querySelector("svg"))).toBe(true);

    fireEvent.click(within(listbox).getByRole("option", { name: "Japan" }));
    expect(submitted(form, "country")).toBe("JP");
  });

  it("leaves out the countries it's told to", async () => {
    render(
      <form aria-label="Working week">
        <CountrySelect
          name="country"
          aria-label="Country"
          leaveOut={["AF", "JP"]}
        />
      </form>,
    );

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Country" }), {
      key: "Enter",
    });

    const listbox = await screen.findByRole("listbox");
    const options = within(listbox).getAllByRole("option");
    expect(options).toHaveLength(247);
    expect(options[0]).toHaveTextContent("Åland Islands");
    expect(
      within(listbox).queryByRole("option", { name: "Japan" }),
    ).not.toBeInTheDocument();
  });

  it("says which country is chosen as it's chosen", async () => {
    const chosen = vi.fn();
    render(
      <form aria-label="Account">
        <CountrySelect
          name="country"
          aria-label="Country"
          onValueChange={chosen}
        />
      </form>,
    );

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Country" }), {
      key: "Enter",
    });
    const listbox = await screen.findByRole("listbox");
    fireEvent.click(within(listbox).getByRole("option", { name: "Japan" }));

    expect(chosen).toHaveBeenCalledWith("JP");
  });
});
