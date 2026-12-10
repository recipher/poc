import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { pickDate } from "../testing";
import { DatePicker } from "./date-picker";

/** The value the form would submit for `name`. */
const submitted = (form: HTMLFormElement, name: string) =>
  new FormData(form).get(name);

function renderInForm(props: Partial<Parameters<typeof DatePicker>[0]> = {}) {
  render(
    <form aria-label="Worker">
      <DatePicker name="startDate" aria-label="Start date" {...props} />
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form");
}

const trigger = () => screen.getByRole("button", { name: "Start date" });

/** The calendar's button for a day of the month it shows. */
const day = (name: RegExp) =>
  screen.findByRole("button", { name }) as Promise<HTMLButtonElement>;

describe("DatePicker", () => {
  it("shows the date it starts with, and submits it", () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    expect(trigger()).toHaveTextContent(/^15 Mar 2021$/);
    expect(submitted(form, "startDate")).toBe("2021-03-15");
  });

  it("starts with none, submitting an empty value", () => {
    const form = renderInForm();

    expect(trigger()).toHaveTextContent("Pick a date");
    expect(submitted(form, "startDate")).toBe("");
  });

  it("chooses none for a default value that isn't a real date", () => {
    const form = renderInForm({ defaultValue: "2026-02-30" });

    expect(submitted(form, "startDate")).toBe("");
  });

  it("submits the day chosen from the calendar, and closes", async () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    fireEvent.click(trigger());
    fireEvent.click(await day(/March 20th, 2021/));

    expect(submitted(form, "startDate")).toBe("2021-03-20");
    expect(trigger()).toHaveTextContent(/^20 Mar 2021$/);
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  });

  it("gets to a day in another year and month from its lists", async () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    await pickDate(trigger(), "1998-11-02");

    expect(submitted(form, "startDate")).toBe("1998-11-02");
  });

  it("can't choose a day outside its first and last", async () => {
    renderInForm({ min: "2021-03-10", max: "2021-03-20" });

    fireEvent.click(trigger());

    expect(await day(/March 9th, 2021/)).toBeDisabled();
    expect(await day(/March 10th, 2021/)).toBeEnabled();
    expect(await day(/March 20th, 2021/)).toBeEnabled();
    expect(await day(/March 21st, 2021/)).toBeDisabled();
  });

  it("clears an optional date, but not a required one", async () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));

    expect(submitted(form, "startDate")).toBe("");
    expect(trigger()).toHaveTextContent("Pick a date");
  });

  it("offers no Clear for a required date", async () => {
    renderInForm({ defaultValue: "2021-03-15", required: true });

    fireEvent.click(trigger());
    await day(/March 15th, 2021/);

    expect(
      screen.queryByRole("button", { name: "Clear" }),
    ).not.toBeInTheDocument();
  });

  it("tells its form of a new date with an input event, the date in place", async () => {
    const heard: string[] = [];
    render(
      <form
        aria-label="Worker"
        onInput={(event) =>
          heard.push(
            new FormData(event.currentTarget).get("startDate") as string,
          )
        }
      >
        <DatePicker
          name="startDate"
          aria-label="Start date"
          defaultValue="2021-03-15"
        />
      </form>,
    );

    await pickDate(trigger(), "2021-03-15");
    expect(heard).toEqual([]);
    await pickDate(trigger(), "2021-03-20");

    expect(heard).toEqual(["2021-03-20"]);
  });

  it("tells a controlled owner what's chosen", async () => {
    const chosen: string[] = [];
    renderInForm({
      value: "2021-03-15",
      onValueChange: (value) => chosen.push(value),
    });

    fireEvent.click(trigger());
    fireEvent.click(await day(/March 1st, 2021/));

    expect(chosen).toEqual(["2021-03-01"]);
  });
});
