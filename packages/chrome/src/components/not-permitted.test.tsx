import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NotPermitted } from "./not-permitted";

describe("NotPermitted", () => {
  it("says only Administrators can use the App it names", () => {
    render(<NotPermitted app="Service" />);

    expect(
      screen.getByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Only Administrators can use Service."),
    ).toBeInTheDocument();
  });
});
