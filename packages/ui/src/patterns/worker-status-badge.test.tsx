import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { WorkerStatusBadge } from "./worker-status-badge";

describe("WorkerStatusBadge", () => {
  it.each([
    ["Active", "secondary"],
    ["On leave", "outline"],
    ["Inactive", "destructive"],
  ])("shows %s as %s", (status, variant) => {
    render(<WorkerStatusBadge status={status} />);

    expect(screen.getByText(status)).toHaveAttribute("data-variant", variant);
  });

  it("shows a status it doesn't know as an outline", () => {
    render(<WorkerStatusBadge status="Seconded" />);

    expect(screen.getByText("Seconded")).toHaveAttribute(
      "data-variant",
      "outline",
    );
  });
});
