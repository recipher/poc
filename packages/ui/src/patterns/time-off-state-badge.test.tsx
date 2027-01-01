import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TimeOffStateBadge } from "./time-off-state-badge";

describe("TimeOffStateBadge", () => {
  it.each([
    ["requested", "Requested", "progress"],
    ["approved", "Approved", "success"],
    ["recorded", "Recorded", "neutral"],
    ["declined", "Declined", "critical"],
    ["cancelled", "Cancelled", "neutral"],
  ])("shows %s as %s, %s", (state, label, tone) => {
    render(<TimeOffStateBadge state={state} />);

    expect(screen.getByText(label)).toHaveAttribute("data-tone", tone);
  });

  it("shows a state it doesn't know as neutral, as it came", () => {
    render(<TimeOffStateBadge state="on-hold" />);

    expect(screen.getByText("on-hold")).toHaveAttribute("data-tone", "neutral");
  });
});
