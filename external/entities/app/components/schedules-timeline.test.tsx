import { Table, TableBody } from "@poc/ui/components/table";
import { TooltipProvider } from "@poc/ui/components/tooltip";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TimelineRow, type TimelineEntry } from "./schedules-timeline";

const regular = { id: "regular", name: "Regular", swatch: "bg-category-1" };
const milestones = [
  { name: "Cutoff", payDate: false },
  { name: "Funding", payDate: false },
  { name: "Pay date", payDate: true },
];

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
    inputs: ["Payroll provider’s Country LU → SI"],
    outOfDate: false,
  },
  versions: [
    {
      number: 1,
      state: "Live",
      approvedBy: "Alice",
      approvedAt: new Date("2026-12-01T23:30:00Z"),
      cells: {
        Cutoff: { date: "Fri 25 Dec", on: "2026-12-25" },
        Funding: { date: "Tue 29 Dec", on: "2026-12-29" },
        "Pay date": { date: "Thu 31 Dec", on: "2026-12-31" },
      },
    },
  ],
};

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
  it("reads as its Pay date, Cycle, Schedule with its status, and its Milestones in order", () => {
    const [row] = renderRow(replacing);

    const cells = within(row!)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells).toEqual([
      "",
      "Thu 31 Dec",
      "Regular",
      "Dec 2026Draft · Replaces v1Payroll provider’s Country LU → SI",
      "Cutoff Fri 25 DecFunding Tue 29 Dec Mon 28 DecPay date Thu 31 Dec",
    ]);
    expect(row).toHaveAttribute("data-status", "draft");
    expect(within(row!).getByText("Draft · Replaces v1")).toHaveAttribute(
      "data-tone",
      "progress",
    );
    expect(row!.querySelector("[data-swatch]")).toHaveClass("bg-category-1");
  });

  it("says who approved a version, and on which day in the reader's zone", () => {
    vi.stubEnv("TZ", "Pacific/Auckland");
    const [, version] = renderRow(replacing, { opened: true });
    vi.unstubAllEnvs();

    expect(version).toHaveTextContent("Approved by Alice, 2 Dec 2026");
  });

  it("names no approver to a Payroll provider's members", () => {
    const [, version] = renderRow(
      {
        ...replacing,
        versions: [{ ...replacing.versions[0]!, approvedBy: undefined }],
      },
      { opened: true },
    );

    expect(version).toHaveTextContent(/Approved \d/);
  });

  it("bolds the Pay date's chip, and a changed date within its chip, a moved one marked with the only arrow", () => {
    const [row] = renderRow(replacing);
    const chip = (name: string) =>
      row!.querySelector(`[data-milestone="${name}"]`)!;

    expect(chip("Pay date")).toHaveClass("font-semibold");
    expect(chip("Cutoff")).not.toHaveClass("font-semibold");
    expect(
      within(chip("Funding") as HTMLElement).getByText("Mon 28 Dec").tagName,
    ).toBe("STRONG");
    expect(chip("Funding").querySelector("s")).toHaveTextContent("Tue 29 Dec");
    expect(chip("Funding").querySelector("svg[data-moved]")).not.toBeNull();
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
      "Thu 31 Dec",
      "",
      "Version 1 LiveApproved by Alice, 1 Dec 2026",
      "Cutoff Fri 25 DecFunding Tue 29 DecPay date Thu 31 Dec",
    ]);
  });

  it("is greyed with no Pay date, no Milestones and no checkbox for a period without a Schedule", () => {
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
    ).toEqual(["", "", "Regular", "Jan 2027No Schedule", ""]);
    expect(row).toHaveClass("text-muted-foreground");
    expect(within(row!).queryByRole("checkbox")).toBeNull();
    expect(within(row!).queryByRole("button")).toBeNull();
  });

  it.each([
    [{ kind: "live", number: 1 }, "success"],
    [{ kind: "draft", replaces: 1 }, "progress"],
    [{ kind: "none" }, undefined],
  ] as const)(
    "is edged in the Tone of its status: %o",
    (periodStatus, tone) => {
      const [row] = renderRow({ ...replacing, periodStatus });

      expect(
        row!.querySelector<HTMLElement>("[data-stripe]")?.dataset.stripe,
      ).toBe(tone);
    },
  );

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
    ).toBe("Dates from more than one Cycle on this day");
  });
});
