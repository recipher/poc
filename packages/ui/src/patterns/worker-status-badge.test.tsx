import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { WorkerStatusBadge } from "./worker-status-badge";

describe("WorkerStatusBadge", () => {
  it.each([
    ["Active", "neutral"],
    ["On leave", "progress"],
    ["Inactive", "neutral"],
  ])("shows %s as %s", (status, tone) => {
    render(<WorkerStatusBadge status={status} />);

    expect(screen.getByText(status)).toHaveAttribute("data-tone", tone);
  });

  it("shows a status it doesn't know as neutral, as it came", () => {
    render(<WorkerStatusBadge status="Seconded" />);

    expect(screen.getByText("Seconded")).toHaveAttribute(
      "data-tone",
      "neutral",
    );
  });
});
