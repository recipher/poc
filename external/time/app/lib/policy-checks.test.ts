// @vitest-environment node
import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createPoliciesData,
  policiesDataContext,
} from "../data/policies.server.ts";
import { policyAction } from "../data/policy-actions.server.ts";
import { setUpDay } from "../test/set-up-day.ts";
import {
  checkBeforeCases,
  checkFullTimeWeek,
  checkHolidays,
  checkLeaveYear,
  checkNewType,
  checkPart,
  checkStandardDay,
  checkTimesheet,
  checkTypeName,
} from "./policy-checks.ts";
import type { PolicyEntry, TypeSettings } from "./policies.ts";
import { todayContext } from "./today.server.ts";
import { settingsValues } from "./type-settings/index.ts";
import { type Part, partFields } from "./type-settings/parts.ts";

type Sent = Record<string, string>;

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const defaultId = (await policies.defaultPolicy()).id;

const leave: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 25,
    steps: { list: [{ months: 60, allowance: 27 }], countFrom: "reachedIn" },
    carryOver: {
      tiers: [{ cap: 5, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
};
const listing: TypeSettings = {
  ...leave,
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: {
      cases: [
        { name: "Death", allowance: 5, deadline: null, mostBlocks: null },
      ],
    },
  },
};

let types = 0;
/** A Type with `settings` in the Default Policy, and another beside it. */
async function typeWith(settings: PolicyEntry) {
  const added = await policies.addType({
    name: `Checked ${(types += 1)}`,
    family: "leave",
  });
  if (!added.ok) throw new Error("It was refused");
  if (settings !== "withdrawn") {
    const set = await policies.setPolicyType(
      defaultId,
      added.value.id,
      settings,
      setUpDay,
    );
    if (!set.ok) throw new Error(`Its settings were refused: ${set.failure}`);
  }
  return added.value.id;
}

/** What the server says is wrong with what a form sends, as the browser would hear it. */
async function serverSays(sent: Sent): Promise<FieldErrors<string>> {
  const context = new RouterContextProvider();
  context.set(userContext, alice);
  context.set(fgaContext, fakeAsker(administratorGrants()));
  context.set(policiesDataContext, policies);
  context.set(todayContext, setUpDay);
  const answer = await policyAction(
    new Request("http://time.poc.localhost/policies/default", {
      method: "POST",
      body: new URLSearchParams(sent),
    }),
    context,
    { country: null, region: null, accountId: null },
    () => Promise.resolve(defaultId),
  );
  const said = "data" in answer ? answer.data : answer;
  return "errors" in said ? said.errors : {};
}

describe("the browser's checks agree with the server's", () => {
  const long = "x".repeat(500);
  it.each<[string, Sent]>([
    ["nothing", {}],
    ["a blank name", { typeName: "  ", family: "leave" }],
    ["a long name", { typeName: long, family: "absence" }],
    ["no Family", { typeName: "A new one" }],
    ["a Family there isn’t", { typeName: "Another new one", family: "other" }],
  ])("on a new Type with %s", async (_, sent) => {
    const said = await serverSays({ intent: "add-type", ...sent });

    expect(said).not.toEqual({});
    expect(checkNewType(sent)).toEqual(said);
  });

  it.each([" ", long, "A name of its own"])(
    "on renaming a Type to “%s”",
    async (typeName) => {
      const typeId = await typeWith("withdrawn");

      expect(checkTypeName({ typeName })).toEqual(
        await serverSays({ intent: "rename-type", typeId, typeName }),
      );
    },
  );

  const all = (
    name: string,
    values: (string | undefined)[],
    rest: Sent = {},
  ): Sent[] =>
    values.map((value) =>
      value === undefined ? rest : { ...rest, [name]: value },
    );
  const numbers = [
    "",
    " ",
    "0",
    "1",
    " 1 ",
    "1.5",
    "-1",
    "7",
    "31",
    "1e1",
    "x",
  ];

  it.each<Sent>([
    ...all("day", [undefined, ...numbers, "28", "29"], {
      from: "date",
      month: "4",
    }),
    ...all("month", [undefined, ...numbers, "12", "13"], { day: "6" }),
    ...all("months", [undefined, ...numbers, "11", "12"], {
      from: "startDate",
    }),
    { from: "elsewhere", day: "1", month: "1" },
    { from: "" },
  ])("on the Leave year $from $day $month $months", async (sent) => {
    expect(checkLeaveYear(sent)).toEqual(
      await serverSays({ intent: "check-leave-year", ...sent }),
    );
  });

  it.each<Sent>([
    {},
    { holidays: "fixed" },
    { holidays: "none" },
    { holidays: "floating" },
    { holidays: "floating", holidaysTypeId: "" },
    { holidays: "floating", holidaysTypeId: "one" },
  ])("on Holidays %o", async (sent) => {
    expect(checkHolidays(sent)).toEqual(
      await serverSays({ intent: "check-holidays", ...sent }),
    );
  });

  it.each<Sent>([
    {},
    { timesheet: "off" },
    { timesheet: "never" },
    { timesheet: "optional", timesheetFrom: "" },
    ...all(
      "timesheetFrom",
      [undefined, "", "2026-06-15", "2026-02-30", "15/06/2026", " 2026-06-15"],
      { timesheet: "required" },
    ),
  ])("on the Timesheet %o", async (sent) => {
    expect(checkTimesheet(sent)).toEqual(
      await serverSays({ intent: "check-timesheet", ...sent }),
    );
  });

  it.each<Sent>([
    ...all("hours", [undefined, ...numbers, "24", "25"], { minutes: "0" }),
    ...all("minutes", [...numbers, "59", "60"], { hours: "7" }),
    { hours: "24", minutes: "1" },
  ])("on the Standard day %o", async (sent) => {
    // The Default always has one, which isn't said of a field.
    const said = await serverSays({ intent: "set-standard-day", ...sent });
    delete said.form;
    expect(checkStandardDay(sent)).toEqual(said);
  });

  it.each<Sent>([
    { days: "", hours: "", minutes: "" },
    ...all("days", [undefined, ...numbers, "8"], {
      hours: "37",
      minutes: "30",
    }),
    ...all("hours", [undefined, ...numbers, "120", "121"], { days: "5" }),
    ...all("minutes", [...numbers, "59", "60"], { days: "5", hours: "37" }),
  ])("on the Full-time week %o", async (sent) => {
    expect(checkFullTimeWeek(sent)).toEqual(
      await serverSays({ intent: "set-full-time-week", ...sent }),
    );
  });

  describe("on a Type's settings", () => {
    const yearly = settingsValues(leave, "days");
    const own = Object.fromEntries(
      Object.entries(yearly).filter(([field]) => !field.startsWith("steps")),
    );
    const occasion = { approval: "on", backdating: "none", counts: "occasion" };
    const step = (years: string, allowance: string) => ({
      years,
      months: "0",
      allowance,
    });
    const steps = (...list: object[]) => ({
      ...partFields("steps", { unit: "days" }),
      steps: JSON.stringify(list),
      stepsCountFrom: "next",
    });
    const cases = (...list: object[]) => ({
      ...partFields("cases", { unit: "days" }),
      occasionGives: "cases",
      cases: JSON.stringify(list),
    });
    const rules = (...list: object[]) => ({
      ...partFields("schedulingRules"),
      schedulingRules: JSON.stringify(list),
    });
    const limit = (amount: number | null) => ({
      kind: "mostInOneBlock",
      length: { amount, unit: "weeks" },
    });
    const sent = (fields: Sent) => ({
      ...partFields("settings"),
      ...own,
      ...fields,
    });

    it.each<[string, TypeSettings, Sent]>([
      ["as they are", leave, sent({})],
      ["no Allowance", leave, sent({ allowance: "" })],
      ["an Allowance of a quarter", leave, sent({ allowance: "1.25" })],
      ["more than the first Step", leave, sent({ allowance: "27" })],
      [
        "Backdating too far",
        leave,
        sent({ backdating: "days", backdatingDays: "0" }),
      ],
      ["no cap", leave, sent({ carryOverCap: "" })],
      [
        "a second Tier no longer",
        leave,
        sent({ secondTier: "on", secondTierCap: "2", secondTierExpiry: "3" }),
      ],
      [
        "a Waiting period of none",
        leave,
        sent({ waitingPeriod: "months", waitingPeriodLength: "0" }),
      ],
      [
        "leave lost before it can be taken",
        leave,
        sent({ accrual: "monthly", canBeTaken: "nextYear" }),
      ],
      [
        "a Rolling period of none",
        leave,
        {
          ...partFields("settings"),
          approval: "on",
          backdating: "none",
          counts: "rolling",
          unit: "days",
          drops: "steps",
          rollingAllowance: "",
          rollingLength: "0",
          rollingLengthUnit: "months",
          rollingRuns: "back",
        },
      ],
      [
        "an Occasion of no amount, and a Deadline of none",
        leave,
        {
          ...partFields("settings"),
          ...occasion,
          unit: "days",
          drops: "steps",
          occasionGives: "one",
          occasionAllowance: "",
          deadlineBy: "start",
          deadlineCount: "0",
          deadlineUnit: "weeks",
          blocksLimited: "on",
          mostBlocks: "0",
        },
      ],
      [
        "an Arrival with every amount blank",
        leave,
        {
          ...partFields("settings"),
          counts: "arrival",
          unit: "weeks",
          drops: "steps",
          arrivalAllowance: "",
          several: "on",
          arrivalAllowanceForSeveral: "",
          windowOpensWeeks: "-1",
          windowCloses: "",
          windowClosesUnit: "weeks",
          blocksLimited: "on",
          mostBlocks: "",
        },
      ],
      ["Steps in order", leave, steps(step("2", "26"), step("5", "27"))],
      ["no Steps", leave, steps()],
      ["a Step with no amount", leave, steps(step("2", ""), step("5", "27"))],
      ["a Step that gives no more", leave, steps(step("2", "20"))],
      ["a Step twice", leave, steps(step("2", "26"), step("2", "27"))],
      ["a Step at no service", leave, steps(step("0", "26"))],
      ["Cases", listing, cases({ name: "Death", occasionAllowance: "3" })],
      ["no Cases", listing, cases()],
      [
        "a Case with nothing, and two of a name",
        listing,
        cases(
          { name: "", occasionAllowance: "" },
          { name: "Birth", occasionAllowance: "1" },
          { name: "birth", occasionAllowance: "1" },
        ),
      ],
      ["a Limit", leave, rules(limit(2))],
      ["a Limit of no length", leave, rules(limit(null))],
      ["two Limits of a kind", leave, rules(limit(2), limit(3))],
      [
        "Protected days kept too long",
        leave,
        { ...partFields("protectedDays"), "protectedBy.other": "99" },
      ],
    ])("%s", async (_, settings, fields) => {
      const typeId = await typeWith(settings);

      expect(
        checkPart(typeId, fields.part as Part, fields, {
          settings,
          above: undefined,
          inherited: "days",
        }),
      ).toEqual(await serverSays({ intent: "set-type", typeId, ...fields }));
    });

    it("says nothing of settings that have changed since, which only the server sees", async () => {
      const typeId = await typeWith(listing);
      const fields = steps(step("2", "26"));
      const standing = { above: undefined, inherited: "days" as const };

      expect(
        checkPart(typeId, "steps", fields, { settings: listing, ...standing }),
      ).toEqual({});
      expect(
        Object.keys(
          await serverSays({ intent: "set-type", typeId, ...fields }),
        ),
      ).toEqual(["form"]);
    });

    it("before its Cases are listed, says all but that there are none", () => {
      expect(
        checkBeforeCases({
          ...occasion,
          backdating: "days",
          backdatingDays: "0",
          unit: "days",
          occasionGives: "cases",
        }),
      ).toEqual({ backdatingDays: expect.any(String) as string });
    });
  });
});
