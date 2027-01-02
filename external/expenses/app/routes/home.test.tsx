import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderAt } from "../test/render";

describe("Expenses' page", () => {
  it("heads it with Expenses, with no Sections, and says there are none yet", async () => {
    renderAt("/");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Expenses" }),
    ).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
    expect(screen.getByText("No Expenses yet")).toBeVisible();
  });
});
