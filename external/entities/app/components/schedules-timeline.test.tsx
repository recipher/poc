import { Table, TableBody } from "@poc/ui/components/table";
import { TooltipProvider } from "@poc/ui/components/tooltip";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TimelineRow, type TimelineEntry } from "./schedules-timeline";

const regular = { id: "regular", name: "Regular", swatch: "bg-indigo-600" };
const milestones = [
  { name: "Cutoff", payDate: false },
  { name: "Funding", payDate: false },
  { name: "Pay date", payDate: true },
];

/**
 * Dec 2026, a Draft replacing version 1 whose Funding moves from Tue 29
 * Dec to Mon 28 Dec, off a Holiday, its Payroll provider having moved;
 * version 1 Live beneath it.
 */
const replacing: TimelineEntry = {
  key: "2026-12-01",
  cycle: regular,
  label: "Dec 2026",
  last: "2026-12-31",
  status: "draft",
  periodStatus: { kind: "draft", replaces: 1 },
  milestones,
  cells: {
    Cutoff: { date: "Fri 25 Dec", on: "2026-12-25" },
    Funding: {
      date: "Mon 28 Dec",
      on: "2026-12-28",
      live: "Tue 29 Dec",
      liveOn: "2026-12-29",
      moved: "Moved from Tue 29 Dec (Midwinter: Payroll provider, SI)",
    },
    "Pay date": { date: "Thu 31 Dec", on: "2026-12-31" },
  },
  draft: {
    id: "draft-1",
    review: "Replaces version 1",
    inputs: ["Payroll provider’s country LU → SI"],
    outOfDate: false,
  },
  versions: [
    {
      number: 1,
      state: "Live",
      approved: "Approved by Alice, 1 Dec 2026",
      cells: {
        Cutoff: { date: "Fri 25 Dec", on: "2026-12-25" },
        Funding: { date: "Tue 29 Dec", on: "2026-12-29" },
        "Pay date": { date: "Thu 31 Dec", on: "2026-12-31" },
      },
    },
  ],
};

/** `entry`'s row, in a table, with its props. */
function renderRow(
  entry: TimelineEntry,
  props: Partial<Parameters<typeof TimelineRow>[0]> = {},
) {
  render(
    <TooltipProvider>
      <Table>
        <TableBody>
          <TimelineRow
            entry={entry}
            opened={false}
            onOpen={() => {}}
            focused={false}
            {...props}
          />
        </TableBody>
      </Table>
    </TooltipProvider>,
  );
  return screen.getAllByRole("row");
}

/** The tooltip `trigger` shows once focused, closed again after. */
async function tooltipOf(trigger: Element) {
  fireEvent.focus(trigger);
  const text = (await screen.findByRole("tooltip")).textContent;
  await act(async () => {
    fireEvent.blur(trigger);
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
  return text;
}

describe("TimelineRow", () => {
  it("reads as its status, Pay date, Cycle, Schedule with its review, and its Milestones as a chain", () => {
    const [row] = renderRow(replacing);

    const cells = within(row!)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells).toEqual([
      "Draft · Replaces v1",
      "",
      "Thu 31 Dec",
      "Regular",
      "Dec 2026Replaces version 1Payroll provider’s country LU → SI",
      "Cutoff Fri 25 Dec→Funding Tue 29 Dec → Mon 28 Dec→Pay date Thu 31 Dec",
    ]);
    expect(row).toHaveAttribute("data-status", "draft");
    expect(row!.querySelector("td")).toHaveClass("bg-amber-500");
    expect(row!.querySelector("[data-swatch]")).toHaveClass("bg-indigo-600");
  });

  it("bolds the Pay date's chip, and a changed date within its chip, a moved one dotted", () => {
    const [row] = renderRow(replacing);
    const chip = (name: string) =>
      row!.querySelector(`[data-milestone="${name}"]`)!;

    expect(chip("Pay date")).toHaveClass("font-semibold");
    expect(chip("Cutoff")).not.toHaveClass("font-semibold");
    expect(
      within(chip("Funding") as HTMLElement).getByText("Mon 28 Dec").tagName,
    ).toBe("STRONG");
    expect(chip("Funding").querySelector("s")).toHaveTextContent("Tue 29 Dec");
    expect(chip("Funding").querySelector("[data-moved]")).not.toBeNull();
    expect(chip("Pay date").querySelector("[data-moved]")).toBeNull();
    expect(chip("Pay date").querySelector("strong")).toBeNull();
  });

  it("explains a changed, moved date in its tooltip, and gives the status in the label's", async () => {
    const [row] = renderRow(replacing);

    const funding = row!.querySelector('[data-milestone="Funding"]')!;
    expect(
      await tooltipOf(funding.querySelector("[data-slot=tooltip-trigger]")!),
    ).toBe(
      "Live: Tue 29 DecMoved from Tue 29 Dec (Midwinter: Payroll provider, SI)",
    );
    const period = row!.querySelector("[data-pay-period]")!;
    expect(
      await tooltipOf(period.querySelector("[data-slot=tooltip-trigger]")!),
    ).toBe("Draft · Replaces v1");
  });

  it("has a checkbox only given a choice, which it reports", () => {
    const onChoose = vi.fn();
    renderRow(replacing, { choice: { chosen: true, onChoose } });

    const box = screen.getByRole("checkbox", { name: "Choose Dec 2026" });
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(onChoose).toHaveBeenCalledWith(false);
  });

  it("asks to open its versions from its label", () => {
    const onOpen = vi.fn();
    const shut = renderRow(replacing, { onOpen });
    expect(shut).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Dec 2026" }));
    expect(onOpen).toHaveBeenCalledWith(true);
  });

  it("lists each version beneath it once opened", () => {
    const [, version] = renderRow(replacing, { opened: true });

    expect(version).toHaveAttribute("data-version", "1");
    expect(
      within(version!)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([
      "",
      "",
      "Thu 31 Dec",
      "",
      "Version 1 LiveApproved by Alice, 1 Dec 2026",
      "Cutoff Fri 25 Dec→Funding Tue 29 Dec→Pay date Thu 31 Dec",
    ]);
  });

  it("is greyed with no Pay date, no chain and no checkbox for a period without a schedule", () => {
    const [row] = renderRow({
      key: "2027-01-01",
      cycle: regular,
      label: "Jan 2027",
      last: "2027-01-31",
      status: "none",
      periodStatus: { kind: "none" },
      milestones,
      versions: [],
    });

    expect(
      within(row!)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["No schedule", "", "", "Regular", "Jan 2027No schedule", ""]);
    expect(row).toHaveClass("text-muted-foreground");
    expect(within(row!).queryByRole("checkbox")).toBeNull();
    expect(within(row!).queryByRole("button")).toBeNull();
  });

  it("rings itself when focused", () => {
    const [row] = renderRow(replacing, { focused: true });

    expect(row).toHaveAttribute("data-focused");
    expect(row).toHaveClass("ring-2");
  });

  it("marks the chips on a day with dates from more than one Cycle, saying so in their tooltips", async () => {
    const [row] = renderRow(replacing, {
      clashes: new Set(["2026-12-25", "2026-12-29"]),
    });
    const chip = (name: string) =>
      row!.querySelector(`[data-milestone="${name}"]`)!;

    expect(chip("Cutoff")).toHaveAttribute("data-clash");
    expect(chip("Cutoff").querySelector("[data-clash-mark]")).not.toBeNull();
    // Only its landed date counts, not the Live one it replaces.
    expect(chip("Funding")).not.toHaveAttribute("data-clash");
    expect(chip("Pay date")).not.toHaveAttribute("data-clash");
    expect(
      await tooltipOf(
        chip("Cutoff").querySelector("[data-slot=tooltip-trigger]")!,
      ),
    ).toBe("Dates from more than one cycle on this day");
  });
});
