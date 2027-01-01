import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PayRunStatusBadge } from "./pay-run-status-badge";

describe("PayRunStatusBadge", () => {
  it.each([
    ["not-started", "Not started", "neutral"],
    ["in-progress", "In progress", "progress"],
    ["blocked", "Blocked", "critical"],
    ["completed", "Completed", "success"],
    ["cancelled", "Cancelled", "neutral"],
  ])("shows %s as %s, %s", (status, label, tone) => {
    render(<PayRunStatusBadge status={status} />);

    expect(screen.getByText(label)).toHaveAttribute("data-tone", tone);
  });

  it("shows a status it doesn't know as neutral, as it came", () => {
    render(<PayRunStatusBadge status="on-hold" />);

    expect(screen.getByText("on-hold")).toHaveAttribute("data-tone", "neutral");
  });
});
