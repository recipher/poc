import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_TIME_PICKER_I18N,
  formatTimeValue,
  mergeTimePickerI18n,
  parseTimeInput,
  parseTimeValue,
  TimePicker,
  TimePickerContent,
  TimePickerInput,
  TimePickerPanel,
  TimePickerValue,
  useTimePicker,
  type TimePickerProps,
} from "./time-picker";

afterEach(() => {
  vi.useRealTimers();
});

/* -------------------------------------------------------------------------- */
/*                                   Helpers                                  */
/* -------------------------------------------------------------------------- */

const list = (name: string) => screen.getByRole("listbox", { name });

const option = (column: string, label: string) =>
  within(list(column)).getByRole("option", { name: label });

/** The labels of a column's options, and which are disabled and selected. */
function column(name: string) {
  const options = within(list(name)).getAllByRole("option");
  return {
    labels: options.map((each) => each.textContent),
    disabled: options
      .filter((each) => each.getAttribute("aria-disabled") === "true")
      .map((each) => each.textContent),
    selected: options
      .filter((each) => each.getAttribute("aria-selected") === "true")
      .map((each) => each.textContent),
  };
}

/** An always-open picker, reporting each new value to `onValueChange`. */
function renderPanel(props: Partial<TimePickerProps> = {}) {
  const onValueChange = vi.fn();
  const view = render(
    <TimePicker aria-label="Start" onValueChange={onValueChange} {...props}>
      <TimePickerPanel />
    </TimePicker>,
  );
  return { onValueChange, ...view };
}

/** A typable field with its popover. */
function renderInput(props: Partial<TimePickerProps> = {}) {
  const onValueChange = vi.fn();
  render(
    <TimePicker aria-label="Start" onValueChange={onValueChange} {...props}>
      <TimePickerInput />
      <TimePickerContent />
    </TimePicker>,
  );
  return {
    onValueChange,
    field: screen.getByRole<HTMLInputElement>("textbox", { name: "Start" }),
  };
}

/** Types `text` into the field and leaves it. */
function enter(field: HTMLElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
}

const key = (target: HTMLElement, name: string, init: object = {}) =>
  fireEvent.keyDown(target, { key: name, ...init });

/* -------------------------------------------------------------------------- */
/*                                   Values                                   */
/* -------------------------------------------------------------------------- */

describe("parseTimeValue", () => {
  it.each([
    ["09:30", { hour: 9, minute: 30, second: 0 }],
    ["9:30", { hour: 9, minute: 30, second: 0 }],
    ["23:59:59", { hour: 23, minute: 59, second: 59 }],
    [" 07:05:09.123 ", { hour: 7, minute: 5, second: 9 }],
  ])("reads %j", (value, time) => {
    expect(parseTimeValue(value)).toEqual(time);
  });

  it.each([
    "",
    null,
    undefined,
    "24:00",
    "12:60",
    "12:00:60",
    "9",
    "9:3",
    "noon",
  ])("reads %j as no value", (value) => {
    expect(parseTimeValue(value)).toBeNull();
  });
});

describe("formatTimeValue", () => {
  const time = { hour: 7, minute: 5, second: 9 };

  it("writes HH:mm by default", () => {
    expect(formatTimeValue(time)).toBe("07:05");
  });

  it("writes HH:mm:ss at second granularity", () => {
    expect(formatTimeValue(time, "second")).toBe("07:05:09");
  });

  it("writes HH:mm at hour granularity, the minute as given", () => {
    expect(formatTimeValue(time, "hour")).toBe("07:05");
  });
});

describe("parseTimeInput", () => {
  it.each([
    ["9", 9, 0, 0],
    ["930", 9, 30, 0],
    ["0930", 9, 30, 0],
    ["93015", 9, 30, 15],
    ["093015", 9, 30, 15],
    ["9:30", 9, 30, 0],
    ["14.30", 14, 30, 0],
    ["14h30", 14, 30, 0],
    ["14:30:15", 14, 30, 15],
    ["2:30 pm", 14, 30, 0],
    ["2:30PM", 14, 30, 0],
    ["2p", 14, 0, 0],
    ["2 p.m.", 14, 0, 0],
    ["12 am", 0, 0, 0],
    ["12 pm", 12, 0, 0],
    ["11:59 a", 11, 59, 0],
    ["１４：３０", 14, 30, 0],
    ["١٤:٣٠", 14, 30, 0],
    ["۱۴:۳۰", 14, 30, 0],
    ["2:30 pm", 14, 30, 0],
  ])("reads %j", (text, hour, minute, second) => {
    expect(parseTimeInput(text)).toEqual({ hour, minute, second });
  });

  it.each([
    "",
    "abc",
    "24",
    "9:3",
    "9:60",
    "9:30:60",
    "1234567",
    "1:2:3:4",
    "13 pm",
    "0 am",
  ])("refuses %j", (text) => {
    expect(parseTimeInput(text)).toBeNull();
  });

  it("reads a localized period on either side", () => {
    const labels = { am: "午前", pm: "午後" };

    expect(parseTimeInput("午後2:30", { labels })).toEqual({
      hour: 14,
      minute: 30,
      second: 0,
    });
    expect(parseTimeInput("9:00 午前", { labels })).toEqual({
      hour: 9,
      minute: 0,
      second: 0,
    });
  });

  it("gives a 12-hour time typed without a period the period it's given, else AM", () => {
    expect(parseTimeInput("2:30", { hourCycle: 12, period: "pm" })).toEqual({
      hour: 14,
      minute: 30,
      second: 0,
    });
    expect(parseTimeInput("2:30", { hourCycle: 12 })).toEqual({
      hour: 2,
      minute: 30,
      second: 0,
    });
    // Not a 12-hour hour: read as 24-hour.
    expect(parseTimeInput("14:30", { hourCycle: 12, period: "am" })).toEqual({
      hour: 14,
      minute: 30,
      second: 0,
    });
  });
});

describe("mergeTimePickerI18n", () => {
  it("gives the defaults themselves without overrides", () => {
    expect(mergeTimePickerI18n()).toBe(DEFAULT_TIME_PICKER_I18N);
    expect(mergeTimePickerI18n({})).toBe(DEFAULT_TIME_PICKER_I18N);
  });

  it("overrides a single label or function, keeping the rest", () => {
    const formatSegment = (value: number) => String(value);
    const merged = mergeTimePickerI18n({
      labels: { now: "Maintenant" },
      functions: { formatSegment },
    });

    expect(merged.labels).toEqual({
      ...DEFAULT_TIME_PICKER_I18N.labels,
      now: "Maintenant",
    });
    expect(merged.functions.formatSegment).toBe(formatSegment);
    expect(merged.functions.formatValue).toBe(
      DEFAULT_TIME_PICKER_I18N.functions.formatValue,
    );
  });
});

/* -------------------------------------------------------------------------- */
/*                                   Columns                                  */
/* -------------------------------------------------------------------------- */

describe("TimePicker's columns", () => {
  it("shows an hour and a minute column, the value selected", () => {
    renderPanel({ defaultValue: "09:30" });

    expect(screen.getByRole("group", { name: "Start" })).toBeInTheDocument();
    expect(screen.getAllByRole("listbox")).toHaveLength(2);
    expect(column("Hour").labels).toHaveLength(24);
    expect(column("Hour").selected).toEqual(["09"]);
    expect(column("Minute").labels).toHaveLength(60);
    expect(column("Minute").selected).toEqual(["30"]);
  });

  it("names an inline panel with its own label when the picker has none", () => {
    render(
      <TimePicker>
        <TimePickerPanel />
      </TimePicker>,
    );

    expect(screen.getByRole("group", { name: "Choose time" })).toBeVisible();
  });

  it("picks an hour, keeping the minute", () => {
    const { onValueChange } = renderPanel({ defaultValue: "09:30" });

    fireEvent.click(option("Hour", "14"));

    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("14:30");
    expect(column("Hour").selected).toEqual(["14"]);
  });

  it("picks from empty as from midnight", () => {
    const { onValueChange } = renderPanel();

    fireEvent.click(option("Minute", "45"));

    expect(onValueChange).toHaveBeenCalledWith("00:45");
  });

  it("says nothing when the pick is the value already", () => {
    const { onValueChange } = renderPanel({ defaultValue: "09:30" });

    fireEvent.click(option("Hour", "09"));

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("offers only the steps", () => {
    renderPanel({ hourStep: 6, minuteStep: 15 });

    expect(column("Hour").labels).toEqual(["00", "06", "12", "18"]);
    expect(column("Minute").labels).toEqual(["00", "15", "30", "45"]);
  });

  it("disables what's outside the window, and the minutes outside it in the shown hour", () => {
    renderPanel({ min: "08:30", max: "17:00", defaultValue: "08:45" });

    const hours = column("Hour");
    expect(hours.disabled).toEqual([
      ...["00", "01", "02", "03", "04", "05", "06", "07"],
      ...["18", "19", "20", "21", "22", "23"],
    ]);
    expect(column("Minute").disabled).toEqual(
      Array.from({ length: 30 }, (_, minute) =>
        String(minute).padStart(2, "0"),
      ),
    );
  });

  it("runs an overnight window when min is after max", () => {
    renderPanel({ min: "22:00", max: "02:00" });

    const enabled = column("Hour").labels.filter(
      (label) => !column("Hour").disabled.includes(label),
    );
    expect(enabled).toEqual(["00", "01", "02", "22", "23"]);
  });

  it("disables the times isTimeDisabled says are", () => {
    const isTimeDisabled = (value: string) => value.startsWith("12:");
    renderPanel({ isTimeDisabled, defaultValue: "11:00" });

    expect(column("Hour").disabled).toEqual(["12"]);
  });

  it("ignores a click on a disabled option", () => {
    const { onValueChange } = renderPanel({ min: "08:00" });

    fireEvent.click(option("Hour", "07"));

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("moves a pick to the nearest time the window allows", () => {
    const { onValueChange } = renderPanel({
      min: "08:30",
      defaultValue: "09:15",
    });

    fireEvent.click(option("Hour", "08"));

    expect(onValueChange).toHaveBeenLastCalledWith("08:30");
  });

  it("aims a later pick from where the clamped one aimed, so the minute comes back", () => {
    const { onValueChange } = renderPanel({
      min: "08:30",
      defaultValue: "09:15",
    });

    fireEvent.click(option("Hour", "08"));
    fireEvent.click(option("Hour", "10"));

    expect(onValueChange.mock.calls).toEqual([["08:30"], ["10:15"]]);
  });

  it("shows a value off the steps with nothing selected, highlighting the step below", () => {
    renderPanel({ minuteStep: 15, defaultValue: "09:20" });

    expect(column("Minute").selected).toEqual([]);
    expect(
      within(list("Minute")).getByRole("option", { name: "15" }),
    ).toHaveAttribute("data-highlighted");
  });

  it("highlights the first selectable time when empty", () => {
    renderPanel({ min: "22:00", max: "02:00" });

    expect(option("Hour", "22")).toHaveAttribute("data-highlighted");
    expect(list("Hour")).toHaveAttribute(
      "aria-activedescendant",
      option("Hour", "22").id,
    );
  });

  describe("in 12-hour time", () => {
    it("shows the hours of the value's half of the day, and a period column after them", () => {
      renderPanel({ hourCycle: 12, defaultValue: "14:30" });

      expect(screen.getAllByRole("listbox")).toHaveLength(3);
      expect(column("Hour").labels).toEqual([
        "12",
        ...Array.from({ length: 11 }, (_, i) => String(i + 1).padStart(2, "0")),
      ]);
      expect(column("Hour").selected).toEqual(["02"]);
      expect(column("AM/PM").selected).toEqual(["PM"]);
      const [, , last] = screen.getAllByRole("listbox");
      expect(last).toBe(list("AM/PM"));
    });

    it("puts the period first at the start", () => {
      renderPanel({ hourCycle: 12, periodPosition: "start" });

      expect(screen.getAllByRole("listbox")[0]).toBe(list("AM/PM"));
    });

    it("moves to the other half of the day by its period", () => {
      const { onValueChange } = renderPanel({
        hourCycle: 12,
        defaultValue: "14:30",
      });

      fireEvent.click(option("AM/PM", "AM"));

      expect(onValueChange).toHaveBeenCalledWith("02:30");
    });

    it("disables a period with no selectable time", () => {
      renderPanel({ hourCycle: 12, min: "13:00", max: "18:00" });

      expect(column("AM/PM").disabled).toEqual(["AM"]);
    });
  });

  it("shows only an hour column at hour granularity, and emits on the hour", () => {
    const { onValueChange } = renderPanel({ granularity: "hour" });

    expect(screen.getAllByRole("listbox")).toEqual([list("Hour")]);
    fireEvent.click(option("Hour", "05"));
    expect(onValueChange).toHaveBeenCalledWith("05:00");
  });

  it("adds a second column at second granularity, and emits seconds", () => {
    const { onValueChange } = renderPanel({
      granularity: "second",
      secondStep: 10,
      defaultValue: "10:20:30",
    });

    expect(column("Second").labels).toEqual([
      "00",
      "10",
      "20",
      "30",
      "40",
      "50",
    ]);
    expect(column("Second").selected).toEqual(["30"]);
    fireEvent.click(option("Second", "50"));
    expect(onValueChange).toHaveBeenCalledWith("10:20:50");
  });

  it("takes custom labels and option text", () => {
    renderPanel({
      defaultValue: "09:05",
      i18n: {
        labels: { hour: "Heure", minute: "Minute (fr)" },
        functions: { formatSegment: (value) => String(value) },
      },
    });

    expect(column("Heure").selected).toEqual(["9"]);
    expect(column("Minute (fr)").selected).toEqual(["5"]);
  });

  it("picks nothing while read-only or disabled", () => {
    const readOnly = renderPanel({ readOnly: true, defaultValue: "09:00" });
    fireEvent.click(option("Hour", "10"));
    expect(readOnly.onValueChange).not.toHaveBeenCalled();
    expect(list("Hour")).toHaveAttribute("aria-readonly", "true");
    readOnly.unmount();

    const disabled = renderPanel({ disabled: true, defaultValue: "09:00" });
    fireEvent.click(option("Hour", "10"));
    expect(disabled.onValueChange).not.toHaveBeenCalled();
    expect(list("Hour")).toHaveAttribute("aria-disabled", "true");
    expect(list("Hour")).toHaveAttribute("tabindex", "-1");
  });

  describe("by keyboard", () => {
    it.each([
      ["ArrowDown", "10:30"],
      ["ArrowUp", "08:30"],
      ["Home", "00:30"],
      ["End", "23:30"],
      ["PageDown", "14:30"],
      ["PageUp", "04:30"],
    ])("%s moves the hour", (name, value) => {
      const { onValueChange } = renderPanel({ defaultValue: "09:30" });

      key(list("Hour"), name);

      expect(onValueChange).toHaveBeenCalledExactlyOnceWith(value);
    });

    it("skips disabled rows, and stops at the ends of the window", () => {
      const { onValueChange } = renderPanel({
        min: "08:00",
        max: "17:00",
        isTimeDisabled: (value) => value.startsWith("10:"),
        defaultValue: "09:00",
      });

      key(list("Hour"), "ArrowDown");
      key(list("Hour"), "Home");
      key(list("Hour"), "End");
      key(list("Hour"), "ArrowDown");

      expect(onValueChange.mock.calls).toEqual([
        ["11:00"],
        ["08:00"],
        ["17:00"],
      ]);
    });

    it("starts from the first selectable time when empty", () => {
      const { onValueChange } = renderPanel({ min: "06:00", max: "20:00" });

      key(list("Hour"), "ArrowDown");

      expect(onValueChange).toHaveBeenCalledWith("06:00");
    });

    it("steps from between rows for a value off the steps", () => {
      const { onValueChange } = renderPanel({
        minuteStep: 15,
        defaultValue: "09:20",
      });

      key(list("Minute"), "ArrowDown");
      expect(onValueChange).toHaveBeenLastCalledWith("09:30");
    });

    it("moves to the neighbouring column with the side arrows", () => {
      renderPanel({ defaultValue: "09:30" });
      list("Hour").focus();

      key(list("Hour"), "ArrowRight");
      expect(list("Minute")).toHaveFocus();
      key(list("Minute"), "ArrowLeft");
      expect(list("Hour")).toHaveFocus();
    });

    it("reads two digits typed together as one number", () => {
      const { onValueChange } = renderPanel({ defaultValue: "09:30" });

      key(list("Hour"), "1");
      key(list("Hour"), "4");

      expect(onValueChange).toHaveBeenLastCalledWith("14:30");
    });

    it("starts again from the second digit when the two make no option", () => {
      const { onValueChange } = renderPanel({ defaultValue: "09:30" });

      key(list("Hour"), "2");
      key(list("Hour"), "7");

      expect(onValueChange.mock.calls).toEqual([["02:30"], ["07:30"]]);
    });

    it("reaches a step by its first digit", () => {
      const { onValueChange } = renderPanel({
        minuteStep: 15,
        defaultValue: "09:00",
      });

      key(list("Minute"), "3");

      expect(onValueChange).toHaveBeenCalledWith("09:30");
    });

    it("types a 12-hour hour by its label", () => {
      const { onValueChange } = renderPanel({
        hourCycle: 12,
        defaultValue: "14:00",
      });

      key(list("Hour"), "5");

      expect(onValueChange).toHaveBeenCalledWith("17:00");
    });

    it("picks a period by its letter", () => {
      const { onValueChange } = renderPanel({
        hourCycle: 12,
        defaultValue: "09:00",
      });

      key(list("AM/PM"), "p");

      expect(onValueChange).toHaveBeenCalledWith("21:00");
    });

    it("ignores other keys, and keys with Ctrl or Meta", () => {
      const { onValueChange } = renderPanel({ defaultValue: "09:00" });

      key(list("Hour"), "x");
      key(list("Hour"), "ArrowDown", { ctrlKey: true });
      key(list("Hour"), "ArrowDown", { metaKey: true });
      key(list("Hour"), "Shift");

      expect(onValueChange).not.toHaveBeenCalled();
    });

    it("picks the highlighted row with Space or Enter when nothing is selected", () => {
      const space = renderPanel({ min: "07:00" });
      key(list("Hour"), " ");
      expect(space.onValueChange).toHaveBeenCalledWith("07:00");
      space.unmount();

      const enter = renderPanel({ min: "07:00" });
      key(list("Hour"), "Enter");
      expect(enter.onValueChange).toHaveBeenCalledWith("07:00");
    });

    it("leaves the selection alone on Space", () => {
      const { onValueChange } = renderPanel({ defaultValue: "09:00" });

      key(list("Hour"), " ");

      expect(onValueChange).not.toHaveBeenCalled();
    });
  });
});

/* -------------------------------------------------------------------------- */
/*                                   Footer                                   */
/* -------------------------------------------------------------------------- */

describe("TimePicker's footer", () => {
  it("offers Now and Clear inline, and no OK", () => {
    renderPanel();

    expect(screen.getByRole("button", { name: "Now" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Clear" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  });

  it("sets now, floored to the steps", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 38, 20));
    const { onValueChange } = renderPanel({ minuteStep: 15 });

    fireEvent.click(screen.getByRole("button", { name: "Now" }));

    expect(onValueChange).toHaveBeenCalledWith("14:30");
  });

  it("sets now with its seconds at second granularity, and on the hour at hour granularity", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 38, 20));
    const seconds = renderPanel({ granularity: "second" });
    fireEvent.click(screen.getByRole("button", { name: "Now" }));
    expect(seconds.onValueChange).toHaveBeenCalledWith("14:38:20");
    seconds.unmount();

    const hours = renderPanel({ granularity: "hour" });
    fireEvent.click(screen.getByRole("button", { name: "Now" }));
    expect(hours.onValueChange).toHaveBeenCalledWith("14:00");
  });

  it("sets now to the nearest selectable time, forward first", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 38, 20));
    const later = renderPanel({ min: "16:00" });
    fireEvent.click(screen.getByRole("button", { name: "Now" }));
    expect(later.onValueChange).toHaveBeenCalledWith("16:00");
    later.unmount();

    const earlier = renderPanel({ max: "12:00" });
    fireEvent.click(screen.getByRole("button", { name: "Now" }));
    expect(earlier.onValueChange).toHaveBeenCalledWith("12:00");
  });

  it("clears the value and hands focus to the first column", () => {
    const { onValueChange } = renderPanel({ defaultValue: "09:30" });

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(onValueChange).toHaveBeenCalledWith(null);
    expect(column("Hour").selected).toEqual([]);
    expect(list("Hour")).toHaveFocus();
  });

  it("disables Now and Clear while read-only", () => {
    renderPanel({ readOnly: true });

    expect(screen.getByRole("button", { name: "Now" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  describe("with requireConfirm", () => {
    it("keeps picks a draft until OK", () => {
      const { onValueChange } = renderPanel({
        requireConfirm: true,
        defaultValue: "09:30",
      });

      fireEvent.click(option("Hour", "14"));
      expect(onValueChange).not.toHaveBeenCalled();
      expect(column("Hour").selected).toEqual(["14"]);

      fireEvent.click(screen.getByRole("button", { name: "OK" }));
      expect(onValueChange).toHaveBeenCalledExactlyOnceWith("14:30");
    });

    it("drops the draft inline on Escape", () => {
      const { onValueChange } = renderPanel({
        requireConfirm: true,
        defaultValue: "09:30",
      });
      fireEvent.click(option("Hour", "14"));

      key(list("Hour"), "Escape");

      expect(column("Hour").selected).toEqual(["09"]);
      fireEvent.click(screen.getByRole("button", { name: "OK" }));
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it("keeps a cleared value a draft too", () => {
      const { onValueChange } = renderPanel({
        requireConfirm: true,
        defaultValue: "09:30",
      });

      fireEvent.click(screen.getByRole("button", { name: "Clear" }));
      expect(onValueChange).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "OK" }));
      expect(onValueChange).toHaveBeenCalledWith(null);
    });
  });
});

/* -------------------------------------------------------------------------- */
/*                               Trigger and popover                          */
/* -------------------------------------------------------------------------- */

describe("TimePicker with its trigger", () => {
  function renderTrigger(props: Partial<TimePickerProps> = {}) {
    const onValueChange = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <TimePicker
        aria-label="Start"
        onValueChange={onValueChange}
        onOpenChange={onOpenChange}
        {...props}
      />,
    );
    return {
      onValueChange,
      onOpenChange,
      trigger: screen.getByRole("button", { name: "Start" }),
    };
  }

  it("shows the placeholder without a value", () => {
    const { trigger } = renderTrigger({ placeholder: "When?" });

    expect(trigger).toHaveTextContent("When?");
    expect(trigger).toHaveAttribute("data-placeholder");
  });

  it("shows the default placeholder", () => {
    const { trigger } = renderTrigger();

    expect(trigger).toHaveTextContent("Select time");
  });

  it.each([
    [{}, "14:05"],
    [{ granularity: "second" as const }, "14:05:09"],
    [{ hourCycle: 12 as const }, "02:05 PM"],
    [{ hourCycle: 12 as const, periodPosition: "start" as const }, "PM 02:05"],
  ])("shows the value as %j does", (props, text) => {
    const { trigger } = renderTrigger({ defaultValue: "14:05:09", ...props });

    expect(trigger).toHaveTextContent(text);
    expect(trigger).not.toHaveAttribute("data-placeholder");
  });

  it("shows midnight and noon as 12 in 12-hour time", () => {
    renderTrigger({ hourCycle: 12, defaultValue: "00:00" });
    expect(screen.getByRole("button", { name: "Start" })).toHaveTextContent(
      "12:00 AM",
    );
  });

  it("opens the columns in a popover, takes a pick at once, and closes on OK", async () => {
    const { trigger, onValueChange, onOpenChange } = renderTrigger({
      defaultValue: "09:30",
    });

    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Start" });
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(option("Hour", "11"));
    expect(onValueChange).toHaveBeenCalledWith("11:30");
    expect(trigger).toHaveTextContent("11:30");

    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("drops a draft when the popover closes without OK", async () => {
    const { trigger, onValueChange } = renderTrigger({
      requireConfirm: true,
      defaultValue: "09:30",
    });
    fireEvent.click(trigger);
    await screen.findByRole("dialog");
    fireEvent.click(option("Hour", "11"));

    key(list("Hour"), "Escape");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(trigger);
    await screen.findByRole("dialog");

    expect(column("Hour").selected).toEqual(["09"]);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("confirms and closes on Alt+ArrowUp from a column", async () => {
    const { trigger, onValueChange } = renderTrigger({
      requireConfirm: true,
      defaultValue: "09:30",
    });
    fireEvent.click(trigger);
    await screen.findByRole("dialog");
    fireEvent.click(option("Hour", "11"));

    key(list("Hour"), "ArrowUp", { altKey: true });

    expect(onValueChange).toHaveBeenCalledWith("11:30");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps Tab inside the popover", async () => {
    const { trigger } = renderTrigger({ defaultValue: "09:30" });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog");
    const ok = within(dialog).getByRole("button", { name: "OK" });

    ok.focus();
    key(ok, "Tab");
    expect(list("Hour")).toHaveFocus();

    key(list("Hour"), "Tab", { shiftKey: true });
    expect(ok).toHaveFocus();
  });

  it("follows a parent's open and value", async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <TimePicker
        aria-label="Start"
        value="09:30"
        open={false}
        onOpenChange={onOpenChange}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Start" });

    fireEvent.click(trigger);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <TimePicker
        aria-label="Start"
        value="16:45"
        open
        onOpenChange={onOpenChange}
      />,
    );
    await screen.findByRole("dialog");
    expect(trigger).toHaveTextContent("16:45");
    expect(column("Hour").selected).toEqual(["16"]);
  });

  it("keeps a controlled value until the parent changes it", () => {
    const onValueChange = vi.fn();
    render(
      <TimePicker value="09:30" onValueChange={onValueChange}>
        <TimePickerPanel />
      </TimePicker>,
    );

    fireEvent.click(option("Hour", "14"));

    expect(onValueChange).toHaveBeenCalledWith("14:30");
    expect(column("Hour").selected).toEqual(["09"]);
  });

  it("doesn't open while disabled", () => {
    const { trigger, onOpenChange } = renderTrigger({ disabled: true });

    expect(trigger).toBeDisabled();
    fireEvent.click(trigger);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("names the trigger by its label and the value", () => {
    render(
      <>
        <span id="start-label">Start</span>
        <TimePicker aria-labelledby="start-label" defaultValue="09:30" />
      </>,
    );

    expect(
      screen.getByRole("button", { name: "Start 09:30" }),
    ).toBeInTheDocument();
  });

  it("marks the trigger invalid", () => {
    const { trigger } = renderTrigger({ invalid: true });

    expect(trigger).toHaveAttribute("aria-invalid", "true");
  });
});

/* -------------------------------------------------------------------------- */
/*                                    Input                                   */
/* -------------------------------------------------------------------------- */

describe("TimePickerInput", () => {
  it("shows the value, and a mask for a placeholder", () => {
    const { field } = renderInput({ defaultValue: "09:30" });

    expect(field).toHaveValue("09:30");
    expect(field).toHaveAttribute("placeholder", "--:--");
  });

  it.each([
    [{ granularity: "second" as const }, "--:--:--"],
    [{ hourCycle: 12 as const }, "--:-- --"],
    [{ hourCycle: 12 as const, periodPosition: "start" as const }, "-- --:--"],
  ])("masks %j as %j", (props, mask) => {
    const { field } = renderInput(props);

    expect(field).toHaveAttribute("placeholder", mask);
  });

  it.each([
    ["930", "09:30"],
    ["14h30", "14:30"],
    ["2p", "14:00"],
    ["2:30 pm", "14:30"],
  ])("reads %j on leaving the field", (text, value) => {
    const { field, onValueChange } = renderInput();

    enter(field, text);

    expect(onValueChange).toHaveBeenCalledWith(value);
    expect(field).toHaveValue(value);
  });

  it("reads the text on Enter", () => {
    const { field, onValueChange } = renderInput();

    fireEvent.change(field, { target: { value: "7:15" } });
    key(field, "Enter");

    expect(onValueChange).toHaveBeenCalledWith("07:15");
  });

  it("puts back the value for text it can't read", () => {
    const { field, onValueChange } = renderInput({ defaultValue: "09:30" });

    enter(field, "25:00");

    expect(onValueChange).not.toHaveBeenCalled();
    expect(field).toHaveValue("09:30");
  });

  it("clears the value when emptied", () => {
    const { field, onValueChange } = renderInput({ defaultValue: "09:30" });

    enter(field, "  ");

    expect(onValueChange).toHaveBeenCalledWith(null);
    expect(field).toHaveValue("");
  });

  it("does nothing when left untouched", () => {
    const { field, onValueChange } = renderInput({ defaultValue: "09:30" });

    fireEvent.blur(field);

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("treats the shown text typed back as no edit", () => {
    const { field, onValueChange } = renderInput({
      defaultValue: "09:30",
      i18n: { functions: { formatValue: () => "half past nine" } },
    });

    expect(field).toHaveValue("half past nine");
    enter(field, "half past nine");

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("puts back the value on Escape", () => {
    const { field, onValueChange } = renderInput({ defaultValue: "09:30" });

    fireEvent.change(field, { target: { value: "11" } });
    key(field, "Escape");

    expect(field).toHaveValue("09:30");
    fireEvent.blur(field);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("snaps typed text to the nearest step", () => {
    const { field, onValueChange } = renderInput({ minuteStep: 15 });

    enter(field, "9:20");

    expect(onValueChange).toHaveBeenCalledWith("09:15");
  });

  it("moves typed text inside the window", () => {
    const { field, onValueChange } = renderInput({ min: "08:00" });

    enter(field, "7:00");

    expect(onValueChange).toHaveBeenCalledWith("08:00");
  });

  it("drops what the granularity doesn't keep", () => {
    const { field, onValueChange } = renderInput({ granularity: "hour" });

    enter(field, "9:45");

    expect(onValueChange).toHaveBeenCalledWith("09:00");
  });

  describe("in 12-hour time", () => {
    it("gives a time typed without a period the period on screen", () => {
      const { field, onValueChange } = renderInput({
        hourCycle: 12,
        defaultValue: "15:00",
      });

      enter(field, "4:30");

      expect(onValueChange).toHaveBeenCalledWith("16:30");
      expect(field).toHaveValue("04:30 PM");
    });

    it("takes the other period when only it is inside the window", () => {
      const { field, onValueChange } = renderInput({
        hourCycle: 12,
        min: "09:00",
        max: "13:00",
      });

      enter(field, "1:00");

      expect(onValueChange).toHaveBeenCalledWith("13:00");
    });

    it("keeps the period on screen when neither is inside the window", () => {
      const { field, onValueChange } = renderInput({
        hourCycle: 12,
        min: "09:00",
        max: "10:00",
      });

      enter(field, "3:00");

      // 03:00, moved to the nearest selectable time.
      expect(onValueChange).toHaveBeenCalledWith("09:00");
    });

    it("sets nothing when no time is selectable", () => {
      const { field, onValueChange } = renderInput({
        hourCycle: 12,
        isTimeDisabled: () => true,
      });

      enter(field, "3:00");

      expect(onValueChange).not.toHaveBeenCalled();
    });
  });

  describe("arrows", () => {
    it("step to the next and previous selectable time", () => {
      const { field, onValueChange } = renderInput({
        minuteStep: 15,
        defaultValue: "09:30",
      });

      key(field, "ArrowUp");
      key(field, "ArrowDown");
      key(field, "ArrowDown");

      expect(onValueChange.mock.calls).toEqual([
        ["09:45"],
        ["09:30"],
        ["09:15"],
      ]);
    });

    it("step down from a value off the steps to the step below", () => {
      const { field, onValueChange } = renderInput({
        minuteStep: 15,
        defaultValue: "09:20",
      });

      key(field, "ArrowDown");

      expect(onValueChange).toHaveBeenCalledWith("09:15");
    });

    it("start from the text being typed", () => {
      const { field, onValueChange } = renderInput({ minuteStep: 15 });

      fireEvent.change(field, { target: { value: "10:00" } });
      key(field, "ArrowUp");

      expect(onValueChange).toHaveBeenCalledWith("10:15");
    });

    it("wrap round midnight", () => {
      const { field, onValueChange } = renderInput({
        minuteStep: 15,
        defaultValue: "23:45",
      });

      key(field, "ArrowUp");

      expect(onValueChange).toHaveBeenCalledWith("00:00");
    });

    it("start from the first selectable time going up when empty", () => {
      const { field, onValueChange } = renderInput({
        min: "22:00",
        max: "02:00",
        minuteStep: 30,
      });

      key(field, "ArrowUp");

      expect(onValueChange).toHaveBeenCalledWith("22:00");
    });

    it("start from the end of the day going down when empty", () => {
      const { field, onValueChange } = renderInput({ minuteStep: 30 });

      key(field, "ArrowDown");

      expect(onValueChange).toHaveBeenCalledWith("23:30");
    });

    it("do nothing while read-only", () => {
      const { field, onValueChange } = renderInput({
        readOnly: true,
        defaultValue: "09:30",
      });

      key(field, "ArrowUp");

      expect(onValueChange).not.toHaveBeenCalled();
    });
  });

  it("opens the popover on Alt+ArrowDown, reading the text first", async () => {
    const { field, onValueChange } = renderInput();

    fireEvent.change(field, { target: { value: "8:00" } });
    key(field, "ArrowDown", { altKey: true });

    expect(onValueChange).toHaveBeenCalledWith("08:00");
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("opens the popover from its clock button", async () => {
    renderInput();

    fireEvent.click(screen.getByRole("button", { name: "Open time picker" }));

    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("leaves a key the page handled alone", () => {
    const onValueChange = vi.fn();
    render(
      <TimePicker
        aria-label="Start"
        defaultValue="09:30"
        onValueChange={onValueChange}
      >
        <TimePickerInput onKeyDown={(event) => event.preventDefault()} />
      </TimePicker>,
    );

    key(screen.getByRole("textbox", { name: "Start" }), "ArrowUp");

    expect(onValueChange).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/*                                    Forms                                   */
/* -------------------------------------------------------------------------- */

describe("TimePicker in a form", () => {
  function renderForm(props: Partial<TimePickerProps> = {}) {
    const view = render(
      <form aria-label="Shift">
        <TimePicker aria-label="Start" name="start" {...props}>
          <TimePickerPanel />
        </TimePicker>
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form");
    const field = view.container.querySelector<HTMLInputElement>(
      "[data-slot=time-picker-field]",
    )!;
    return { form, field };
  }

  it("submits the value under its name, empty without one", () => {
    const { form } = renderForm({ defaultValue: "09:30" });
    expect(new FormData(form).get("start")).toBe("09:30");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(new FormData(form).get("start")).toBe("");
  });

  it("puts the default back when the form resets", async () => {
    const { form } = renderForm({ defaultValue: "09:30" });
    fireEvent.click(option("Hour", "14"));
    expect(new FormData(form).get("start")).toBe("14:30");

    act(() => form.reset());

    await waitFor(() => expect(new FormData(form).get("start")).toBe("09:30"));
    expect(column("Hour").selected).toEqual(["09"]);
  });

  it("leaves the value alone when a reset is cancelled", async () => {
    const { form } = renderForm({ defaultValue: "09:30" });
    fireEvent.click(option("Hour", "14"));
    form.addEventListener("reset", (event) => event.preventDefault());

    act(() => form.reset());
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));

    expect(new FormData(form).get("start")).toBe("14:30");
  });

  it("hands focus from its field to the first column, as a failed required check gives it", () => {
    const { field } = renderForm({ required: true });

    expect(field).toBeRequired();
    act(() => field.focus());

    expect(list("Hour")).toHaveFocus();
  });

  it("hands focus from its field to the trigger", () => {
    const inputRef = vi.fn();
    const { container } = render(
      <TimePicker
        aria-label="Start"
        name="start"
        required
        inputRef={inputRef}
      />,
    );
    const field = container.querySelector<HTMLInputElement>(
      "[data-slot=time-picker-field]",
    )!;

    act(() => field.focus());

    expect(screen.getByRole("button", { name: "Start" })).toHaveFocus();
    expect(inputRef).toHaveBeenCalledWith(field);
  });

  it("puts nothing in the form without a name or required", () => {
    const { container } = render(<TimePicker aria-label="Start" />);

    expect(container.querySelector("[data-slot=time-picker-field]")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*                                     API                                    */
/* -------------------------------------------------------------------------- */

describe("useTimePicker", () => {
  function Controls() {
    const api = useTimePicker();
    return (
      <div>
        <output aria-label="Value">{api.value ?? "none"}</output>
        <output aria-label="Open">{String(api.open)}</output>
        <button type="button" onClick={() => api.setValue("07:45")}>
          Set
        </button>
        <button type="button" onClick={() => api.setValue("7:4")}>
          Set nonsense
        </button>
        <button type="button" onClick={api.clear}>
          Empty
        </button>
        <button type="button" onClick={api.now}>
          Set now
        </button>
        <button type="button" onClick={() => api.setOpen(true)}>
          Show
        </button>
        <button type="button" onClick={api.confirm}>
          Done
        </button>
      </div>
    );
  }

  const value = () => screen.getByRole("status", { name: "Value" });

  it("gives the value, and sets, clears and sets it to now", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 38, 20));
    render(
      <TimePicker defaultValue="09:30">
        <Controls />
      </TimePicker>,
    );

    expect(value()).toHaveTextContent("09:30");
    fireEvent.click(screen.getByRole("button", { name: "Set" }));
    expect(value()).toHaveTextContent("07:45");
    fireEvent.click(screen.getByRole("button", { name: "Empty" }));
    expect(value()).toHaveTextContent("none");
    fireEvent.click(screen.getByRole("button", { name: "Set now" }));
    expect(value()).toHaveTextContent("14:38");
    fireEvent.click(screen.getByRole("button", { name: "Set nonsense" }));
    expect(value()).toHaveTextContent("none");
  });

  it("sets a value as given, off the steps and past a draft", () => {
    render(
      <TimePicker defaultValue="09:30" minuteStep={15} requireConfirm>
        <Controls />
      </TimePicker>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Set" }));

    expect(value()).toHaveTextContent("07:45");
  });

  it("opens and confirms", async () => {
    render(
      <TimePicker defaultValue="09:30">
        <Controls />
        <TimePickerContent />
      </TimePicker>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(await screen.findByRole("dialog")).toBeVisible();
    expect(screen.getByRole("status", { name: "Open" })).toHaveTextContent(
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("TimePickerValue", () => {
  it("shows the value, or the placeholder", () => {
    const { rerender } = render(
      <TimePicker value={null}>
        <TimePickerValue placeholder="No time" />
      </TimePicker>,
    );
    expect(screen.getByText("No time")).toHaveAttribute("data-placeholder");

    rerender(
      <TimePicker value="18:00">
        <TimePickerValue placeholder="No time" />
      </TimePicker>,
    );
    expect(screen.getByText("18:00")).not.toHaveAttribute("data-placeholder");
  });

  it("refuses to render outside a TimePicker", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => render(<TimePickerValue />)).toThrow(
      "TimePickerValue must be used within a TimePicker",
    );
    error.mockRestore();
  });
});
