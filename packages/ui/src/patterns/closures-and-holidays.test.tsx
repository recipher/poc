import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickDate } from "../testing";
import {
  ClosuresAndHolidays,
  type EditingDays,
  type OwnDay,
} from "./closures-and-holidays";

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

const days: OwnDay[] = [
  { kind: "workedHoliday", date: "2026-03-03" },
  {
    kind: "holiday",
    name: "St Andrew’s Day",
    date: "2026-11-30",
    region: "GB-SCT",
    worked: false,
  },
  { kind: "closure", date: "2026-12-24", name: "Christmas Eve" },
  {
    kind: "holiday",
    name: "Boxing Day",
    date: "2026-12-26",
    observed: "2026-12-28",
    worked: true,
  },
];

const shared = {
  country: "GB" as const,
  year: 2026,
  years: [2026, 2027],
  onYearChange: () => {},
  held: true,
};

const list = () => screen.getByRole("list", { name: "Holidays" });
const rows = () =>
  within(list())
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const button = (name: string) => screen.getByRole("button", { name });

/** An App that sends nothing: "Works" and "Fails" stand for its answer. */
function Editor({
  sent = () => {},
  invalid,
}: {
  sent?: (fields: object) => void;
  invalid?: EditingDays["invalid"];
}) {
  const [shown, setShown] = useState(days);
  const [form, setForm] = useState<Record<string, unknown>>();
  const [added, setAdded] = useState(0);
  return (
    <>
      <ClosuresAndHolidays
        {...shared}
        days={shown}
        editing={{
          saving: form !== undefined,
          added,
          invalid,
          renderForm: ({ onSubmit, ...props }) => (
            <form
              {...props}
              onSubmit={(event) => {
                onSubmit?.(event);
                if (event.defaultPrevented) return;
                event.preventDefault();
                const { submitter } = event.nativeEvent as SubmitEvent;
                const fields = Object.fromEntries(
                  new FormData(event.currentTarget, submitter),
                );
                sent(fields);
                setForm(fields);
              }}
            />
          ),
        }}
      />
      <button
        onClick={() => {
          if (form?.intent === "add") setAdded(added + 1);
          else if (form?.day === "closure") {
            setShown(shown.filter(({ kind }) => kind !== "closure"));
          }
          setForm(undefined);
        }}
      >
        Works
      </button>
      <button onClick={() => setForm(undefined)}>Fails</button>
    </>
  );
}

/** Presses a button as a User does, with focus on it. */
function press(name: string) {
  button(name).focus();
  fireEvent.click(button(name));
}

describe("the days", () => {
  it("says what each is, with its Observed date and Region where it has one", () => {
    render(<ClosuresAndHolidays {...shared} days={days} />);

    expect(rows()).toEqual([
      "3 MarNo Holiday on this dateWorked",
      "30 NovSt Andrew’s DayScotland",
      "24 DecChristmas EveClosure",
      "26 DecBoxing DayWorkedObserved 28 Dec",
    ]);
  });

  it("offers no form or button to a User who can't change them", () => {
    render(<ClosuresAndHolidays {...shared} days={days} />);

    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("tells a year with no Holidays from one whose Holidays aren't known", () => {
    const { rerender } = render(<ClosuresAndHolidays {...shared} days={[]} />);
    expect(screen.getByText("No Holidays in 2026")).toBeVisible();

    rerender(<ClosuresAndHolidays {...shared} held={false} days={[]} />);
    expect(
      screen.getByText("No Holidays for United Kingdom 2026 yet"),
    ).toBeVisible();
    expect(screen.queryByText("No Holidays in 2026")).not.toBeInTheDocument();
  });
});

describe("changing them", () => {
  it.each([
    [
      "Restore Holiday on 3 Mar 2026",
      { day: "holiday", date: "2026-03-03", intent: "restore" },
    ],
    [
      "Remove St Andrew’s Day",
      {
        day: "holiday",
        date: "2026-11-30",
        holiday: "St Andrew’s Day",
        intent: "remove",
      },
    ],
    [
      "Remove Closure on 24 Dec 2026",
      { day: "closure", date: "2026-12-24", intent: "remove" },
    ],
    [
      "Restore Boxing Day",
      {
        day: "holiday",
        // The day it's taken.
        date: "2026-12-28",
        holiday: "Boxing Day",
        intent: "restore",
      },
    ],
  ])("sends what “%s” does", (name, fields) => {
    const sent = vi.fn();
    render(<Editor sent={sent} />);

    press(name);

    expect(sent).toHaveBeenCalledExactlyOnceWith(fields);
  });

  it("adds a Closure, then starts the form again with focus on its date", async () => {
    const sent = vi.fn();
    render(<Editor sent={sent} />);
    await pickDate(screen.getByRole("button", { name: /^Date/ }), "2026-08-14");
    fireEvent.change(screen.getByRole("textbox", { name: "Name (optional)" }), {
      target: { value: "Summer" },
    });

    press("Add Closure");

    expect(sent).toHaveBeenCalledExactlyOnceWith({
      day: "closure",
      date: "2026-08-14",
      name: "Summer",
      intent: "add",
    });
    fireEvent.click(button("Works"));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByRole("button", { name: /^Date/ })).toHaveFocus();
  });

  it("asks for a date beside its field, and sends nothing", () => {
    const sent = vi.fn();
    render(<Editor sent={sent} />);

    press("Add Closure");

    expect(sent).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a date", { selector: "p" })).toBeVisible();
  });

  it("shows why a Closure was refused beside its date, keeping what was typed", () => {
    render(
      <Editor
        invalid={{
          errors: { date: "It’s already a Closure" },
          values: { date: "2026-12-24", name: "Again" },
        }}
      />,
    );

    expect(screen.getByText("It’s already a Closure")).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveValue("Again");
  });
});

describe("while a change is sent", () => {
  it("disables every button, and keeps focus", () => {
    render(<Editor />);

    press("Remove St Andrew’s Day");

    for (const name of [
      "Add Closure",
      "Remove St Andrew’s Day",
      "Restore Boxing Day",
    ]) {
      expect(button(name)).toBeDisabled();
    }
    const whole = screen.getByRole("group", { name: "Closures and Holidays" });
    expect(whole).toHaveFocus();

    fireEvent.click(button("Fails"));
    expect(button("Remove St Andrew’s Day")).toHaveFocus();
  });

  it("keeps focus in the editor once the button has gone", () => {
    render(<Editor />);

    press("Remove Closure on 24 Dec 2026");
    fireEvent.click(button("Works"));

    expect(
      screen.queryByRole("button", { name: "Remove Closure on 24 Dec 2026" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Closures and Holidays" }),
    ).toHaveFocus();
  });
});
