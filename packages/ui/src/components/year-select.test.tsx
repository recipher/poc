import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { YearSelect } from "./year-select";

const open = () => {
  const trigger = screen.getByRole("combobox", { name: "Year" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return screen.getAllByRole("option").map((option) => option.textContent);
};

describe("YearSelect", () => {
  it("shows the year, and hands back the one chosen", () => {
    const onChoose = vi.fn();
    render(
      <YearSelect year={2027} years={[2026, 2027, 2028]} onChoose={onChoose} />,
    );

    expect(screen.getByRole("combobox", { name: "Year" })).toHaveTextContent(
      "2027",
    );
    expect(open()).toEqual(["2026", "2027", "2028"]);
    fireEvent.keyDown(screen.getByRole("option", { name: "2028" }), {
      key: "Enter",
    });
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(2028);
  });

  it("offers the year in use in its place, where the years leave it out", () => {
    render(<YearSelect year={2024} years={[2023, 2026]} onChoose={() => {}} />);

    expect(open()).toEqual(["2023", "2024", "2026"]);
  });
});
