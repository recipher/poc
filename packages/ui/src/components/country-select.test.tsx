import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CountrySelect } from "./country-select";

/** The value the form would submit for `name`. */
const submitted = (name: string) =>
  new FormData(screen.getByRole<HTMLFormElement>("form")).get(name);

function renderInForm(
  props: Partial<Parameters<typeof CountrySelect>[0]> = {},
) {
  render(
    <form aria-label="Account">
      <CountrySelect name="country" aria-label="Country" {...props} />
    </form>,
  );
}

const trigger = () => screen.getByRole("combobox", { name: "Country" });

/** Opens the list, resolving to it. */
async function open() {
  fireEvent.click(trigger());
  return screen.findByRole("listbox");
}

/** Searches the open list for `text`, resolving to the names it offers. */
function search(listbox: HTMLElement, text: string) {
  fireEvent.change(screen.getByPlaceholderText("Search by name or code"), {
    target: { value: text },
  });
  return within(listbox)
    .queryAllByRole("option")
    .map((option) => option.textContent);
}

describe("CountrySelect", () => {
  it("submits the chosen country's code, showing its name and flag", () => {
    renderInForm({ defaultValue: "FR" });

    expect(trigger()).toHaveTextContent(/^France$/);
    expect(trigger().querySelector('[data-slot^="flag"]')).not.toBeNull();
    expect(submitted("country")).toBe("FR");
  });

  it("starts with no country, submitting nothing", () => {
    renderInForm();

    expect(trigger()).toHaveTextContent(/^Choose a country$/);
    expect(submitted("country")).toBe("");
  });

  it("offers every country by name, each with its flag, and no none", async () => {
    renderInForm();

    const options = within(await open()).getAllByRole("option");
    expect(options).toHaveLength(249);
    expect(options[0]).toHaveTextContent(/^Afghanistan$/);
    expect(
      options.every((option) => option.querySelector('[data-slot^="flag"]')),
    ).toBe(true);

    fireEvent.click(screen.getByRole("option", { name: "Japan" }));
    expect(submitted("country")).toBe("JP");
  });

  it("finds a country by its name or its code, ignoring case", async () => {
    renderInForm();
    const listbox = await open();

    expect(search(listbox, "united k")).toEqual(["United Kingdom"]);
    expect(search(listbox, "gb")).toEqual(["United Kingdom"]);
    expect(search(listbox, "qx")).toEqual([]);
  });

  it("leaves out the countries it's told to", async () => {
    renderInForm({ leaveOut: ["AF", "JP"] });

    const listbox = await open();
    const options = within(listbox).getAllByRole("option");
    expect(options).toHaveLength(247);
    expect(options[0]).toHaveTextContent("Åland Islands");
    expect(search(listbox, "JP")).toEqual([]);
  });

  it("says which country is chosen as it's chosen", async () => {
    const chosen = vi.fn();
    renderInForm({ onValueChange: chosen });

    await open();
    fireEvent.click(screen.getByRole("option", { name: "Japan" }));

    expect(chosen).toHaveBeenCalledWith("JP");
  });

  it("is marked required for assistive tech", () => {
    renderInForm({ required: true });

    expect(trigger()).toHaveAttribute("aria-required", "true");
  });
});
