import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { Calendar } from "./calendar";

it("reads out the days of a calendar that chooses none the British way", () => {
  render(<Calendar month={new Date(2026, 8, 1)} />);

  expect(
    screen.getByRole("gridcell", { name: "Saturday 5 September 2026" }),
  ).toBeInTheDocument();
});
