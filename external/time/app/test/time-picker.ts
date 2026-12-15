import { fireEvent } from "@testing-library/react";

/**
 * Types `time`, `HH:MM`, into a time picker's field
 * (`@poc/ui/components/time-picker`) and leaves it, which applies it, as a
 * person moving between fields does.
 */
export function enterTime(field: HTMLElement, time: string) {
  fireEvent.change(field, { target: { value: time } });
  fireEvent.blur(field);
}
