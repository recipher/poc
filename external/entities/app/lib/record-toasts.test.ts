import { describe, expect, it } from "vitest";

import { recordToasts } from "./record-toasts";

const toastsOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return recordToasts(form);
};

describe("recordToasts", () => {
  it.each([
    [{ legalName: "Recipher Ltd" }, "Saved Recipher Ltd"],
    [
      { intent: "add", legalName: "Recipher Ltd", payGroupName: "Weekly" },
      "Added Recipher Ltd",
    ],
    [
      { intent: "renew-all", payrollProviderName: "Liffey" },
      "Renewed every member of Liffey",
    ],
    [
      { intent: "revert", milestoneSetName: "Busy", version: "2" },
      "Reverted Busy to version 2",
    ],
    [{ intent: "remove", email: "pam@ours.test" }, "Removed pam@ours.test"],
    [{ intent: "add", payGroupName: "Weekly" }, "Added Weekly"],
    [{ intent: "archive", cycleName: "Bonus" }, "Archived Bonus"],
    [
      { intent: "approve", payGroupName: "Weekly", draft: "1" },
      "Approved 1 Schedule for Weekly",
    ],
    [
      { intent: "generate", name: "Leavers" },
      "Generated Schedules for Leavers",
    ],
    [
      { intent: "generate-all", generatingFor: "all Legal Entities" },
      "Started generating Schedules for all Legal Entities",
    ],
  ])("says what %j did, by the record it names", (fields, saved) => {
    expect(toastsOf(fields).saved).toBe(saved);
  });

  it("leaves a failure to the dialog, where the form asked first", () => {
    expect(
      toastsOf({ intent: "archive", operationsTeamName: "UK Payroll" }),
    ).toMatchObject({
      failed: "Couldn’t archive UK Payroll: something went wrong. Try again.",
      refused: "You no longer have permission to archive UK Payroll.",
      failedIn: "dialog",
    });
    expect(
      toastsOf({ intent: "restore", operationsTeamName: "UK Payroll" }),
    ).toMatchObject({ failedIn: "toast" });
  });
});
