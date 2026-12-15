import { fireEvent, screen, within } from "@testing-library/react";

/**
 * Sets a time picker (`@poc/ui/components/time-picker`) to `time`, `HH:MM`,
 * as a person does: opens it from `trigger`, picks the hour and the minute
 * in its columns, and presses OK, as the Week sheet's pickers keep picks a
 * draft until then.
 */
export function pickTime(trigger: HTMLElement, time: string) {
  const [hour, minute] = time.split(":");
  fireEvent.click(trigger);
  fireEvent.click(
    within(screen.getByRole("listbox", { name: "Hour" })).getByRole("option", {
      name: hour,
    }),
  );
  fireEvent.click(
    within(screen.getByRole("listbox", { name: "Minute" })).getByRole(
      "option",
      { name: minute },
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "OK" }));
}
