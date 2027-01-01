import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { pickDate } from "../testing";
import { DatePicker } from "./date-picker";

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

const trigger = () => screen.getByRole("button", { name: /^Start date / });

const day = (name: RegExp) =>
  screen.findByRole("button", { name }) as Promise<HTMLButtonElement>;

afterEach(() => {
  vi.useRealTimers();
});

describe("DatePicker", () => {
  it("shows the date it starts with, and submits it", () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    expect(trigger()).toHaveTextContent(/^15 Mar 2021$/);
    expect(submitted(form, "startDate")).toBe("2021-03-15");
  });

  it("says its date as well as its label", () => {
    const { unmount } = render(
      <DatePicker
        name="start"
        aria-label="Start date"
        defaultValue="2021-03-15"
      />,
    );
    expect(
      screen.getByRole("button", { name: "Start date 15 Mar 2021" }),
    ).toBeVisible();
    unmount();

    render(
      <>
        <label htmlFor="start">Start date</label>
        <DatePicker
          name="start"
          id="start"
          aria-describedby="help"
          defaultValue="2021-03-15"
        />
        <p id="help">The first day at work</p>
      </>,
    );
    expect(
      screen.getByRole("button", { name: "Start date" }),
    ).toHaveAccessibleDescription("15 Mar 2021 The first day at work");
  });

  it("starts with none, submitting an empty value", () => {
    const form = renderInForm();

    expect(trigger()).toHaveTextContent("Choose a date");
    expect(submitted(form, "startDate")).toBe("");
  });

  it("chooses none for a default value that isn't a real date", () => {
    const form = renderInForm({ defaultValue: "2026-02-30" });

    expect(submitted(form, "startDate")).toBe("");
  });

  it("submits the day chosen from the calendar, and closes", async () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    fireEvent.click(trigger());
    fireEvent.click(await day(/^Saturday 20 March 2021/));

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

    expect(await day(/^Tuesday 9 March 2021/)).toBeDisabled();
    expect(await day(/^Wednesday 10 March 2021/)).toBeEnabled();
    expect(await day(/^Saturday 20 March 2021/)).toBeEnabled();
    expect(await day(/^Sunday 21 March 2021/)).toBeDisabled();
  });

  it("reads its days and months out the British way", async () => {
    vi.useFakeTimers({
      now: new Date(2026, 8, 7, 12),
      toFake: ["Date"],
    });
    renderInForm({ defaultValue: "2026-09-05" });

    fireEvent.click(trigger());

    expect(
      await day(/^Saturday 5 September 2026, selected$/),
    ).toBeInTheDocument();
    expect(await day(/^Today, Monday 7 September 2026$/)).toBeInTheDocument();
    expect(
      screen.getByRole("grid", { name: "September 2026" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("combobox", { name: /month/i })).getByRole(
        "option",
        { name: "Sep" },
      ),
    ).toBeInTheDocument();
  });

  it("clears an optional date, but not a required one", async () => {
    const form = renderInForm({ defaultValue: "2021-03-15" });

    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));

    expect(submitted(form, "startDate")).toBe("");
    expect(trigger()).toHaveTextContent("Choose a date");
  });

  it("offers no Clear for a required date", async () => {
    renderInForm({ defaultValue: "2021-03-15", required: true });

    fireEvent.click(trigger());
    await day(/^Monday 15 March 2021/);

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
    fireEvent.click(await day(/^Monday 1 March 2021/));

    expect(chosen).toEqual(["2021-03-01"]);
  });
});
