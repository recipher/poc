import { describe, expect, it } from "vitest";

import {
  keepScheduleSearch,
  scheduleListSearchOf,
  scheduleSearchFor,
} from "./schedule-search";

describe("the Schedules tab's options in the search", () => {
  it("keeps every option, beside the list's own Show Archived", () => {
    const search =
      "?q=payroll&archived&view=month&month=2027-01&year=2027&hide=regular,abc&hide-holidays=legalEntity,account&archived-cycles&unscheduled";
    expect(scheduleListSearchOf(search)).toMatchObject({
      query: "payroll",
      archived: true,
      view: "month",
      month: "2027-01-01",
      year: 2027,
      hide: ["regular", "abc"],
      hideHolidays: ["legalEntity", "account"],
      archivedCycles: true,
      unscheduled: true,
    });
    expect(keepScheduleSearch(search)).toBe(search);
  });

  it("leaves out the defaults, and values it doesn't know", () => {
    expect(scheduleSearchFor(scheduleListSearchOf(""))).toBe("");
    expect(
      keepScheduleSearch(
        "?view=week&month=2027-13&year=soon&hide=,&hide-holidays=nobody",
      ),
    ).toBe("");
  });
});
