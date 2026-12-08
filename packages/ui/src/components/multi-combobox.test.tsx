import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { MultiCombobox, type MultiComboboxOption } from "./multi-combobox";

const options: MultiComboboxOption[] = [
  { value: "GB-ENG", label: "England" },
  { value: "GB-NIR", label: "Northern Ireland" },
  { value: "GB-SCT", label: "Scotland" },
  { value: "GB-WLS", label: "Wales" },
];

/** The values the form would submit for `name`. */
const submitted = (form: HTMLFormElement, name: string) =>
  new FormData(form).getAll(name);

function renderInForm(defaultValue?: string[]) {
  render(
    <form aria-label="Holiday">
      <MultiCombobox
        name="regions"
        aria-label="Regions"
        options={options}
        emptyLabel="Nationwide"
        countLabel={(count) => `${count} Regions`}
        searchPlaceholder="Search regions"
        defaultValue={defaultValue}
      />
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form");
}

const trigger = () => screen.getByRole("combobox", { name: "Regions" });

const open = async () => {
  fireEvent.click(trigger());
  return screen.findByRole("listbox");
};

describe("MultiCombobox", () => {
  it("shows the empty label and submits nothing when none is chosen", () => {
    const form = renderInForm();

    expect(trigger()).toHaveTextContent(/^Nationwide$/);
    expect(submitted(form, "regions")).toEqual([]);
  });

  it("names the chosen options in the order offered, and submits each", () => {
    const form = renderInForm(["GB-SCT", "GB-ENG"]);

    expect(trigger()).toHaveTextContent(/^England, Scotland$/);
    expect(submitted(form, "regions")).toEqual(["GB-ENG", "GB-SCT"]);
  });

  it("counts the chosen options when there are too many to name", () => {
    const form = renderInForm(["GB-ENG", "GB-SCT", "GB-WLS"]);

    expect(trigger()).toHaveTextContent(/^3 Regions$/);
    expect(submitted(form, "regions")).toEqual(["GB-ENG", "GB-SCT", "GB-WLS"]);
  });

  it("drops a default value it doesn't offer", () => {
    const form = renderInForm(["GB-ZZZ", "GB-WLS"]);

    expect(trigger()).toHaveTextContent(/^Wales$/);
    expect(submitted(form, "regions")).toEqual(["GB-WLS"]);
  });

  it("offers every option, checking the chosen ones", async () => {
    renderInForm(["GB-NIR"]);

    const listbox = await open();
    expect(listbox).toHaveAttribute("aria-multiselectable", "true");
    expect(
      within(listbox)
        .getAllByRole("option")
        .map((option) => [
          option.textContent,
          option.getAttribute("aria-checked"),
        ]),
    ).toEqual([
      ["England", "false"],
      ["Northern Ireland", "true"],
      ["Scotland", "false"],
      ["Wales", "false"],
    ]);
  });

  it("filters the options by name as the User types", async () => {
    renderInForm();
    const listbox = await open();
    const search = screen.getByPlaceholderText("Search regions");

    fireEvent.change(search, { target: { value: "LAND" } });
    expect(
      within(listbox)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["England", "Northern Ireland", "Scotland"]);

    fireEvent.change(search, { target: { value: "GB-" } });
    expect(within(listbox).queryAllByRole("option")).toEqual([]);
    expect(listbox).toHaveTextContent("Nothing matches.");
  });

  it("toggles several options, staying open", async () => {
    const form = renderInForm(["GB-NIR"]);
    const listbox = await open();
    const option = (name: string) =>
      within(listbox).getByRole("option", { name });

    fireEvent.click(option("Wales"));
    fireEvent.click(option("England"));
    fireEvent.click(option("Northern Ireland"));

    expect(submitted(form, "regions")).toEqual(["GB-ENG", "GB-WLS"]);
    expect(trigger()).toHaveTextContent(/^England, Wales$/);
    expect(option("Wales")).toHaveAttribute("aria-checked", "true");
    expect(option("Northern Ireland")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("works with the keyboard", async () => {
    const user = userEvent.setup();
    const form = renderInForm();

    await user.tab();
    expect(trigger()).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByPlaceholderText("Search regions")).toHaveFocus();

    await user.keyboard("wal{Enter}");
    await user.clear(screen.getByPlaceholderText("Search regions"));
    await user.keyboard("{ArrowDown}{Enter}");
    expect(submitted(form, "regions")).toEqual(["GB-NIR", "GB-WLS"]);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveTextContent(/^Northern Ireland, Wales$/);
  });
});
