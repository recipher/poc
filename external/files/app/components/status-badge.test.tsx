import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { type ShownStatus, shownStatuses } from "../lib/everything";
import { StatusBadges } from "./status-badge";

const tones: Record<ShownStatus, string> = {
  checking: "progress",
  available: "progress",
  open: "progress",
  answered: "progress",
  collected: "success",
  completed: "success",
  recalled: "neutral",
  expired: "neutral",
  cancelled: "neutral",
  erased: "neutral",
  needs_team: "warning",
  reported: "critical",
  misdelivery: "critical",
  refused: "critical",
  overdue: "critical",
};

it.each(Object.entries(tones))("shows %s in its tone", (status, tone) => {
  const shown = status as ShownStatus;
  render(<StatusBadges shown={[shown]} />);

  expect(screen.getByText(shownStatuses[shown])).toHaveAttribute(
    "data-tone",
    tone,
  );
});

it("calms what's overdue once it's answered", () => {
  render(<StatusBadges shown={["overdue", "answered"]} />);

  expect(screen.getByText("Overdue")).toHaveAttribute("data-tone", "neutral");
});
