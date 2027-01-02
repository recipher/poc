import { fireEvent, screen } from "@testing-library/react";
import { expect } from "vitest";

const yearSelect = () => screen.getByRole("combobox", { name: "Year" });

export const expectYear = (year: string) =>
  expect(yearSelect()).toHaveTextContent(year);

/** Chooses `year` from the page's `YearSelect`. */
export async function chooseYear(year: string) {
  fireEvent.keyDown(yearSelect(), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: year }));
  expectYear(year);
}
