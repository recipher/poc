import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  cleared,
  type Filter,
  Filters,
  type FilterValues,
  inUse,
  showArchived,
} from "./filters";

const account: Filter = {
  kind: "select",
  name: "account",
  label: "Account",
  all: "All Accounts",
  options: [
    { value: "acme", label: "Acme Construction" },
    { value: "brightside", label: "Brightside Homes" },
  ],
};
const overdue: Filter = { kind: "switch", name: "overdue", label: "Overdue" };
const dates = ({ from, to }: FilterValues): Filter => ({
  kind: "other",
  names: ["from", "to"],
  label: "Pay date",
  chip: from || to ? `Paid ${String(from)} to ${String(to)}` : undefined,
  control: <input aria-label="Paid from" />,
});

/** An App whose address is its state. */
function Page({
  starts = {},
  offered = () => [account, overdue, showArchived],
  onChange,
}: {
  starts?: FilterValues;
  offered?: (values: FilterValues) => readonly Filter[];
  onChange?: (changed: FilterValues) => void;
}) {
  const [values, setValues] = useState(starts);
  return (
    <Filters
      noun={{ many: "Pay runs" }}
      search={{ query: "", onSearch: () => {} }}
      offered={offered(values)}
      values={values}
      onChange={(changed) => {
        onChange?.(changed);
        setValues({ ...values, ...changed });
      }}
    />
  );
}

const button = (name = "Filter") => screen.getByRole("button", { name });
const chips = () =>
  screen
    .queryAllByRole("button", { name: /^Remove filter: / })
    .map((each) => each.getAttribute("aria-label")!.split(": ")[1]);
const remove = (label: string) => button(`Remove filter: ${label}`);

/** Presses a button as a keyboard does, with the focus on it. */
function press(element: HTMLElement) {
  act(() => element.focus());
  fireEvent.click(element);
}

// jsdom takes a document whose focus is on its body for one not in use.
beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

describe("Filters", () => {
  it("offers every filter in a panel named after the list", async () => {
    render(<Page />);
    expect(chips()).toEqual([]);
    expect(screen.queryByText("Clear filters")).toBeNull();

    fireEvent.click(button());

    const panel = within(
      await screen.findByRole("dialog", { name: "Filter Pay runs" }),
    );
    expect(panel.getByRole("combobox", { name: "Account" })).toHaveTextContent(
      "All Accounts",
    );
    expect(panel.getByRole("switch", { name: "Overdue" })).not.toBeChecked();
    fireEvent.click(panel.getByRole("switch", { name: "Show Archived" }));

    expect(panel.getByRole("switch", { name: "Show Archived" })).toBeChecked();
    expect(chips()).toEqual(["Archived"]);
  });

  it("chooses from a select, whose first choice is no filter", async () => {
    const onChange = vi.fn();
    render(<Page onChange={onChange} />);
    fireEvent.click(button());
    const choose = async (name: string) => {
      fireEvent.click(await screen.findByRole("combobox"));
      fireEvent.click(await screen.findByRole("option", { name }));
    };

    await choose("Brightside Homes");
    expect(onChange).toHaveBeenLastCalledWith({ account: "brightside" });
    expect(
      screen.getByText("Brightside Homes", { selector: "li *" }),
    ).toBeInTheDocument();

    await choose("All Accounts");
    expect(onChange).toHaveBeenLastCalledWith({ account: undefined });
  });

  it("counts those in use, and clears them all in one change", () => {
    const onChange = vi.fn();
    render(
      <Page
        starts={{ account: "acme", archived: true, from: "1 Mar", to: "9 Mar" }}
        offered={(values) => [account, overdue, dates(values), showArchived]}
        onChange={onChange}
      />,
    );

    expect(button("Filter, 3 in use")).toBeInTheDocument();
    expect(chips()).toEqual([
      "Acme Construction",
      "Paid 1 Mar to 9 Mar",
      "Archived",
    ]);
    press(button("Clear filters"));

    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      account: undefined,
      overdue: undefined,
      from: undefined,
      to: undefined,
      archived: undefined,
    });
    expect(chips()).toEqual([]);
    expect(button()).toHaveFocus();
  });

  it("removes one by its chip, and moves focus to the next, the last, then the button", () => {
    render(
      <Page starts={{ account: "acme", overdue: true, archived: true }} />,
    );

    press(remove("Overdue"));
    expect(chips()).toEqual(["Acme Construction", "Archived"]);
    expect(remove("Archived")).toHaveFocus();

    press(remove("Archived"));
    expect(remove("Acme Construction")).toHaveFocus();

    press(remove("Acme Construction"));
    expect(button()).toHaveFocus();
  });

  it("leaves focus where the User moved it before the chip went", () => {
    const props = {
      noun: { many: "Workers" },
      offered: [showArchived],
      onChange: () => {},
      search: { query: "", onSearch: () => {} },
    };
    const { rerender } = render(
      <Filters {...props} values={{ archived: true }} />,
    );
    press(remove("Archived"));
    act(() => screen.getByRole("searchbox").focus());
    rerender(<Filters {...props} values={{}} />);

    expect(chips()).toEqual([]);
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("still shows a choice that's no longer offered, as it narrows the list", () => {
    render(<Page starts={{ account: "gone" }} />);

    expect(chips()).toEqual(["Unknown Account"]);
  });

  it("sits beside an App's own search box", () => {
    render(
      <Filters
        noun={{ many: "Workers" }}
        offered={[showArchived]}
        values={{}}
        onChange={() => {}}
        searchBox={<input aria-label="Ours" />}
      />,
    );

    expect(
      screen.getByRole("textbox", { name: "Ours" }).nextElementSibling,
    ).toBe(button());
  });

  it("leaves its button to phones when a table's heads have the filters", () => {
    render(
      <Filters
        noun={{ many: "Workers" }}
        offered={[showArchived]}
        values={{ archived: true }}
        onChange={() => {}}
        inHeads
      />,
    );

    expect(button("Filter, 1 in use")).toHaveClass("md:hidden");
    expect(chips()).toEqual(["Archived"]);
  });

  it("opens its panel from the bottom on a phone", async () => {
    vi.stubGlobal("innerWidth", 390);
    render(<Page />);
    fireEvent.click(button());

    const panel = await screen.findByRole("dialog", {
      name: "Filter Pay runs",
    });
    expect(
      within(panel).getByRole("button", { name: "Close" }),
    ).toBeInTheDocument();
    press(within(panel).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(button()).toHaveFocus());
  });
});

it("names the filters in use, and undoes them, for a list with no matches", () => {
  const offered = [account, overdue, showArchived];

  expect(inUse(offered, { account: "acme", archived: true })).toEqual([
    "Acme Construction",
    "Archived",
  ]);
  // One the list doesn't offer isn't named.
  expect(inUse([showArchived], { account: "acme" })).toEqual([]);
  expect(cleared(offered)).toEqual({
    account: undefined,
    overdue: undefined,
    archived: undefined,
  });
});
