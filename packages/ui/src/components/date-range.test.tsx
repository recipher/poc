import { fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { pickDate } from "../testing";
import { DateRange } from "./date-range";

const ends = {
  first: { name: "firstDay", label: "First day" },
  last: { name: "lastDay", label: "Last day" },
};

function renderRange({
  value: initial = { first: "", last: "" },
  onValueChange,
  ...props
}: Partial<ComponentProps<typeof DateRange>> = {}) {
  function Form() {
    const [value, setValue] = useState(initial);
    return (
      <form aria-label="Time off">
        <DateRange
          {...ends}
          {...props}
          value={value}
          onValueChange={(next) => {
            onValueChange?.(next);
            setValue(next);
          }}
        />
      </form>
    );
  }
  render(<Form />);
  const form = screen.getByRole<HTMLFormElement>("form");
  return () => Object.fromEntries(new FormData(form));
}

const picker = (name: RegExp | string) => screen.getByRole("button", { name });
const day = (name: RegExp) => screen.findByRole("button", { name });

describe("DateRange", () => {
  it("submits each date under its name, its label and error tied to it", () => {
    const submitted = renderRange({
      value: { first: "2027-03-15", last: "2027-03-18" },
      last: { ...ends.last, error: "Give a last day" },
    });

    expect(submitted()).toEqual({
      firstDay: "2027-03-15",
      lastDay: "2027-03-18",
    });
    expect(picker("First day")).toHaveAccessibleDescription(/^15 Mar 2027 ?$/);
    expect(picker("First day")).not.toHaveAttribute("aria-invalid");
    expect(picker("Last day")).toHaveAccessibleDescription(
      "18 Mar 2027 Give a last day",
    );
    expect(picker("Last day")).toHaveAttribute("aria-invalid", "true");
  });

  it("offers no last date before the first, nor either outside its limits", async () => {
    const submitted = renderRange({
      value: { first: "2027-03-15", last: "2027-03-18" },
      min: "2027-03-08",
      max: "2027-03-24",
      required: true,
    });

    fireEvent.click(picker("Last day"));
    expect(await day(/ 14 March 2027/)).toBeDisabled();
    expect(await day(/ 15 March 2027/)).toBeEnabled();
    expect(await day(/ 24 March 2027/)).toBeEnabled();
    expect(await day(/ 25 March 2027/)).toBeDisabled();
    fireEvent.click(await day(/ 24 March 2027/));

    await expect(pickDate(picker("First day"), "2027-03-07")).rejects.toThrow(
      /doesn't offer/,
    );
    fireEvent.click(await day(/ 8 March 2027/));
    expect(submitted()).toEqual({
      firstDay: "2027-03-08",
      lastDay: "2027-03-24",
    });
  });

  it("moves the last date of a required range with a first after it, or with none", async () => {
    const onValueChange = vi.fn();
    const submitted = renderRange({ required: true, onValueChange });

    await pickDate(picker("First day"), "2027-03-15");
    expect(submitted()).toEqual({
      firstDay: "2027-03-15",
      lastDay: "2027-03-15",
    });

    await pickDate(picker("Last day"), "2027-03-18");
    await pickDate(picker("First day"), "2027-03-16");
    expect(submitted()).toEqual({
      firstDay: "2027-03-16",
      lastDay: "2027-03-18",
    });

    await pickDate(picker("First day"), "2027-03-22");
    expect(onValueChange).toHaveBeenLastCalledWith({
      first: "2027-03-22",
      last: "2027-03-22",
    });
  });

  it("leaves either end of an optional range open, each limiting the other", async () => {
    const submitted = renderRange({
      size: "sm",
      first: { name: "from", label: "Pay date from", placeholder: "From" },
      last: { name: "to", label: "Pay date to", placeholder: "To" },
    });

    await pickDate(picker("Pay date to To"), "2027-03-18");
    expect(submitted()).toEqual({ from: "", to: "2027-03-18" });

    const from = picker("Pay date from From");
    await expect(pickDate(from, "2027-03-19")).rejects.toThrow(/doesn't offer/);
    fireEvent.click(await day(/ 18 March 2027/));
    expect(submitted()).toEqual({ from: "2027-03-18", to: "2027-03-18" });
  });

  it("draws a field between the two", () => {
    renderRange({ between: <input aria-label="Weeks" /> });

    const [first, weeks, last] = [
      picker("First day"),
      screen.getByRole("textbox", { name: "Weeks" }),
      picker("Last day"),
    ];
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(first.compareDocumentPosition(weeks) & follows).toBeTruthy();
    expect(weeks.compareDocumentPosition(last) & follows).toBeTruthy();
  });
});
