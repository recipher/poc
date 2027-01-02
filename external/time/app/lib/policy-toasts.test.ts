import { describe, expect, it } from "vitest";

import { policyToasts } from "./policy-toasts";

const savedBy = (fields: Record<string, string>) => {
  const submitted = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    submitted.set(name, value);
  }
  return policyToasts(submitted);
};

describe("what a toast says once a Policy's dialog has saved", () => {
  const name = "Annual leave";
  it.each([
    [
      { intent: "set-type", part: "settings", name },
      "Saved Annual leave’s settings",
    ],
    [{ intent: "set-type", part: "steps", name }, "Saved Annual leave’s Steps"],
    [{ intent: "set-type", part: "cases", name }, "Saved Annual leave’s Cases"],
    [
      { intent: "set-type", part: "protectedDays", name },
      "Saved Annual leave’s Protected days",
    ],
    [
      { intent: "set-type", part: "schedulingRules", name },
      "Saved Annual leave’s Scheduling rules",
    ],
    [{ intent: "clear-type", name }, "Handed back Annual leave’s settings"],
    [
      { intent: "clear-type", was: "offered", name },
      "Stopped offering Annual leave",
    ],
    [
      { intent: "clear-type", was: "withdrawn", name },
      "Stopped withdrawing Annual leave",
    ],
    [{ intent: "withdraw-type", name }, "Withdrew Annual leave"],
    [{ intent: "add-type", typeName: " Study leave " }, "Added Study leave"],
    [
      { intent: "rename-type", name, typeName: "Holiday" },
      "Renamed Annual leave to Holiday",
    ],
    [{ intent: "set-leave-year" }, "Saved the Leave year"],
    [{ intent: "clear-leave-year" }, "Handed back the Leave year"],
    [{ intent: "set-holidays" }, "Saved the Holidays"],
    [{ intent: "set-timesheet" }, "Saved the Timesheet"],
    [{ intent: "set-standard-day" }, "Saved the Standard day"],
    [{ intent: "clear-full-time-week" }, "Handed back the Full-time week"],
  ] as [Record<string, string>, string][])("for %o is %s", (fields, saved) => {
    expect(savedBy(fields)).toMatchObject({ saved, failedIn: "dialog" });
  });

  it.each([
    [{}, "Added Botswana’s Policy"],
    // There already, setting nothing.
    [{ there: "true" }, "Saved Botswana’s Policy"],
  ])("for a Policy set up in one go, with %o, is %s", (fields, saved) => {
    const said = savedBy({
      intent: "add-policy",
      setup: "{}",
      name: "Botswana",
      ...fields,
    });
    expect(said?.saved).toBe(saved);
    // On its own page, so nothing is there to hide a toast.
    expect(said?.failedIn).toBeUndefined();
  });

  it.each([
    "check-type",
    "check-timesheet",
    "check-leave-year",
    "preview-type",
  ])("is nothing for %s, which saves nothing", (intent) =>
    expect(savedBy({ intent, name })).toBeUndefined(),
  );
});
