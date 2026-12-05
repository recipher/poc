import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Combobox, type ComboboxOption } from "./combobox";

const options: ComboboxOption[] = [
  { value: "01A", label: "Acme Construction" },
  { value: "01B", label: "Brightside Homes" },
  { value: "01C", label: "Cobalt Facilities", archived: true },
];

/** The value the form would submit for `name`. */
const submitted = (form: HTMLFormElement, name: string) =>
  new FormData(form).get(name);

function renderInForm(defaultValue?: string) {
  render(
    <form aria-label="Worker">
      <Combobox
        name="accountId"
        aria-label="Account"
        options={options}
        none="No account"
        searchPlaceholder="Search accounts"
        defaultValue={defaultValue}
      />
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form");
}

const open = async () => {
  fireEvent.click(screen.getByRole("combobox", { name: "Account" }));
  return screen.findByRole("listbox");
};

describe("Combobox", () => {
  it("shows and submits the chosen option", () => {
    const form = renderInForm("01B");

    expect(screen.getByRole("combobox", { name: "Account" })).toHaveTextContent(
      /^Brightside Homes$/,
    );
    expect(submitted(form, "accountId")).toBe("01B");
  });

  it("starts with none, submitting an empty value", () => {
    const form = renderInForm();

    expect(screen.getByRole("combobox", { name: "Account" })).toHaveTextContent(
      "No account",
    );
    expect(submitted(form, "accountId")).toBe("");
  });

  it("chooses none for a default value it doesn't offer", () => {
    const form = renderInForm("01Z");

    expect(screen.getByRole("combobox", { name: "Account" })).toHaveTextContent(
      "No account",
    );
    expect(submitted(form, "accountId")).toBe("");
  });

  it("offers none and every option by name, marking an Archived one", async () => {
    renderInForm();

    const listbox = await open();
    const offered = within(listbox).getAllByRole("option");
    expect(offered.map((option) => option.textContent)).toEqual([
      "No account",
      "Acme Construction",
      "Brightside Homes",
      "Cobalt FacilitiesArchived",
    ]);
  });

  it("filters the options by name as the User types", async () => {
    renderInForm();
    const listbox = await open();

    fireEvent.change(screen.getByPlaceholderText("Search accounts"), {
      target: { value: "SIDE" },
    });

    expect(
      within(listbox)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Brightside Homes"]);
  });

  it("doesn't match an option's value", async () => {
    renderInForm();
    const listbox = await open();

    fireEvent.change(screen.getByPlaceholderText("Search accounts"), {
      target: { value: "01" },
    });

    expect(within(listbox).queryAllByRole("option")).toEqual([]);
    expect(listbox).toHaveTextContent("Nothing matches.");
  });

  it("chooses an option, and none to clear it", async () => {
    const form = renderInForm("01A");

    fireEvent.click(
      within(await open()).getByRole("option", { name: "Brightside Homes" }),
    );
    expect(submitted(form, "accountId")).toBe("01B");
    expect(screen.getByRole("combobox", { name: "Account" })).toHaveTextContent(
      /^Brightside Homes$/,
    );
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.click(
      within(await open()).getByRole("option", { name: "No account" }),
    );
    expect(submitted(form, "accountId")).toBe("");
  });
});
