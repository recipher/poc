import { describe, expect, it } from "vitest";

import { isTimesheetSaved, timesheetToasts } from "./timesheet-toasts";

const sent = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return timesheetToasts(form);
};

describe("what saving a Timesheet says", () => {
  it("names the day, recorded or filled by Same as", () => {
    expect(sent({ date: "2026-06-15" }).saved).toBe("Saved Mon 15 Jun 2026");
    expect(
      sent({ intent: "sameAs", from: "2026-06-12", to: "2026-06-15" }).saved,
    ).toBe("Saved Mon 15 Jun 2026");
    expect(sent({ date: "nonsense" }).failed).toBe(
      "Couldn’t save the day: something went wrong. Try again.",
    );
  });

  it("is nothing where nothing was saved", () => {
    expect(isTimesheetSaved({ ok: true, date: "2026-06-15" })).toBe(true);
    expect(isTimesheetSaved({ ok: false, error: "No" })).toBe(false);
    expect(isTimesheetSaved({ ok: true, filled: ["2026-06-15"] })).toBe(true);
    expect(isTimesheetSaved({ ok: true, filled: [] })).toBe(false);
  });
});
