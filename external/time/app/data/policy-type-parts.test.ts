// @vitest-environment node
import { userContext } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { readHistory } from "@poc/history";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { OccasionCase } from "../lib/cases.ts";
import type {
  OccasionSetting,
  PerLeaveYear,
  TypeSettings,
} from "../lib/policies.ts";
import type { Steps } from "../lib/steps.ts";
import { todayContext } from "../lib/today.server.ts";
import { createPoliciesData, policiesDataContext } from "./policies.server.ts";
import { policyAction } from "./policy-actions.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Each of a Type's dialogs sends its own part of the settings (`part`), put
// into what's stored as it saves, so one never undoes another's. In each
// case the Netherlands' Policy is edited, over the Default.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createPoliciesData(db, alice, memoryPublisher());
const today = "2027-06-01";

const added = async (name: string) => {
  const type = await data.addType({ name, family: "leave" });
  if (!type.ok) throw new Error(`${name} was refused`);
  return type.value.id;
};
const defaultId = (await data.defaultPolicy()).id;
const country = await data.addPolicy({
  country: "NL",
  region: null,
  accountId: null,
});
if (!country.ok) throw new Error("NL was refused");
const countryId = country.value.id;
const sick = await added("Protecting");

let typeId: string;
let types = 0;
beforeEach(async () => {
  typeId = await added(`Edited ${(types += 1)}`);
});

async function submit(fields: Record<string, string>) {
  const context = new RouterContextProvider();
  context.set(userContext, alice);
  context.set(fgaContext, fakeAsker(administratorGrants()));
  context.set(policiesDataContext, data);
  context.set(todayContext, today);
  const request = new Request("http://time.poc.localhost/policies/NL", {
    method: "POST",
    body: new URLSearchParams({ intent: "set-type", typeId, ...fields }),
  });
  return policyAction(
    request,
    context,
    { country: "NL", region: null, accountId: null },
    () => Promise.resolve(countryId),
  );
}

const saved = { intent: "set-type", ok: true };

async function set(settings: TypeSettings, policyId = countryId) {
  const result = await data.setPolicyType(policyId, typeId, settings, today);
  if (!result.ok) throw new Error(`Refused: ${result.failure}`);
}
const setAbove = (settings: TypeSettings) => set(settings, defaultId);

const entry = async () =>
  (await data.policyAt({ country: "NL", region: null, accountId: null }))!
    .entries[typeId];
const changes = async () =>
  (await readHistory(db, { record: "policy", id: countryId })).changes.length;

/** That sending `fields` is refused with `errors`, and writes nothing. */
async function expectRefused(
  fields: Record<string, string>,
  errors: Record<string, string>,
) {
  const [was, wasChanges] = [await entry(), await changes()];
  expect(await submit(fields)).toMatchObject({ data: { errors } });
  expect(await entry()).toEqual(was);
  expect(await changes()).toBe(wasChanges);
}
const changedSince = {
  form: "This Type’s settings have changed since you opened this: close it and open it again",
};

const steps: Steps = {
  countFrom: "next",
  list: [
    { months: 12, allowance: 26 },
    { months: 60, allowance: 30 },
  ],
};
const carryOver: PerLeaveYear["carryOver"] = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [{ typeId: sick, expiryMonths: 12 }],
};
const schedulingRules = [
  { kind: "mostInOneBlock", length: { amount: 10, unit: "days" } },
] as const;

/** 20 days per Leave year with Steps, Protected days and a Scheduling rule. */
const yearly = (of: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance: 20,
    steps,
    carryOver,
    proRate: true,
    schedulingRules,
    ...of,
  },
});
const without = yearly({
  steps: undefined,
  schedulingRules: undefined,
  carryOver: { ...carryOver, protectedBy: [] },
});
const inHours = yearly({
  unit: "hours",
  allowance: 9600,
  steps: undefined,
  carryOver: { ...carryOver, tiers: [{ cap: 2400, expiryMonths: 3 }] },
});
const notCounted: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "none" },
};

/** The Type's own dialog, as it sends `yearly`, its Allowance now 21. */
const settingsPart = {
  part: "settings",
  drops: "",
  approval: "on",
  backdating: "none",
  counts: "leaveYear",
  unit: "days",
  allowance: "21",
  carriesOver: "on",
  carryOverCap: "5",
  carryOverExpiry: "3",
  proRateShown: "on",
  proRate: "on",
};
const stepsPart = {
  part: "steps",
  partUnit: "days",
  stepsCountFrom: "reachedIn",
  steps: JSON.stringify([{ years: "2", months: "0", allowance: "28" }]),
};
const newSteps: Steps = {
  countFrom: "reachedIn",
  list: [{ months: 24, allowance: 28 }],
};
const protectedPart = {
  part: "protectedDays",
  [`protectedBy.${sick}`]: "never",
};
const newProtected = {
  ...carryOver,
  protectedBy: [{ typeId: sick, expiryMonths: null }],
};
const newRules = [
  { kind: "shortestBlock", length: { amount: 2, unit: "days" } },
] as const;
const rulesPart = {
  part: "schedulingRules",
  schedulingRules: JSON.stringify(newRules),
};

const oneCase = (name: string, allowance: number): OccasionCase => ({
  name,
  allowance,
  deadline: null,
  mostBlocks: null,
});
const occasion = (of: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { cases: [oneCase("Marriage", 2)] },
    ...of,
  },
});
const casesPart = {
  part: "cases",
  partUnit: "days",
  occasionGives: "cases",
  cases: JSON.stringify([{ name: "Bereavement", occasionAllowance: "4" }]),
};
const newCases = { cases: [oneCase("Bereavement", 4)] };

describe("two Administrators saving different parts, each from a page loaded before the other saved", () => {
  const pairs = [
    { name: "Steps", part: stepsPart, now: { steps: newSteps } },
    {
      name: "Protected days",
      part: protectedPart,
      now: { carryOver: newProtected },
    },
    {
      name: "Scheduling rules",
      part: rulesPart,
      now: { schedulingRules: newRules },
    },
  ];
  it.each(pairs)(
    "keeps both the Allowance and the $name",
    async ({ part, now }) => {
      for (const order of [
        [settingsPart, part],
        [part, settingsPart],
      ]) {
        await set(yearly());
        for (const fields of order) expect(await submit(fields)).toEqual(saved);
        expect(await entry()).toEqual(yearly({ allowance: 21, ...now }));
      }
    },
  );

  it("keeps both the approval and the Cases", async () => {
    const settings = {
      part: "settings",
      drops: "",
      backdating: "unlimited",
      counts: "occasion",
      unit: "days",
      occasionGives: "cases",
    };
    for (const order of [
      [settings, casesPart],
      [casesPart, settings],
    ]) {
      await set(occasion());
      for (const fields of order) expect(await submit(fields)).toEqual(saved);
      expect(await entry()).toEqual({
        ...occasion({ gives: newCases }),
        approval: false,
        backdating: "unlimited",
      });
    }
  });
});

describe("a part of a Type the Policy doesn't set", () => {
  it.each([
    { name: "Steps", part: stepsPart, now: { steps: newSteps } },
    {
      name: "Protected days",
      part: protectedPart,
      now: { carryOver: newProtected },
    },
    {
      name: "Scheduling rules",
      part: rulesPart,
      now: { schedulingRules: newRules },
    },
    {
      name: "the Type's own dialog",
      part: settingsPart,
      now: { allowance: 21 },
    },
  ])(
    "copies the rest from the layer above as it stands on saving: $name",
    async ({ part, now }) => {
      await setAbove(without);
      // Changed above once the page has loaded.
      await setAbove(yearly({ accrual: "upfront" }));

      expect(await submit(part)).toEqual(saved);

      expect(await entry()).toEqual(
        yearly({
          ...(part !== settingsPart && { accrual: "upfront" }),
          ...now,
        }),
      );
    },
  );

  it("copies it where the Policy withdraws the Type", async () => {
    await setAbove(yearly());
    await data.withdrawPolicyType(countryId, typeId, setUpDay);
    expect(await submit(stepsPart)).toEqual(saved);
    expect(await entry()).toEqual(yearly({ steps: newSteps }));
  });
});

describe("a part that no longer fits", () => {
  it.each([
    { name: "Steps in days, now in hours", part: stepsPart, now: inHours },
    { name: "Steps, now not counted", part: stepsPart, now: notCounted },
    {
      name: "Protected days, now not counted",
      part: protectedPart,
      now: notCounted,
    },
    {
      name: "Scheduling rules, now per Occasion",
      part: rulesPart,
      now: occasion(),
    },
    {
      name: "Cases, now one amount",
      part: casesPart,
      now: occasion({
        gives: { allowance: 3, deadline: null, mostBlocks: null },
      }),
    },
    {
      name: "Cases in days, now in weeks",
      part: casesPart,
      now: occasion({ unit: "weeks" }),
    },
    { name: "Cases, now per Leave year", part: casesPart, now: yearly() },
  ])("is refused, writing nothing: $name", async ({ part, now }) => {
    await set(now);
    await expectRefused(part, changedSince);
  });

  it("is refused where no Policy offers the Type any more", async () => {
    await expectRefused(stepsPart, changedSince);
  });

  it("is refused in a unit left to the layers above, once they come to another", async () => {
    await setAbove(inHours);
    await expectRefused(
      { ...settingsPart, unit: "inherit", inheritedUnit: "days" },
      changedSince,
    );
  });

  it.each([
    {
      name: "Steps",
      kept: yearly({ schedulingRules: undefined }),
      named: "steps",
    },
    {
      name: "Scheduling rules",
      kept: yearly({ steps: undefined }),
      named: "schedulingRules",
    },
  ])(
    "is refused where it would drop $name the dialog didn't say it drops, and saved where it did",
    async ({ kept, named }) => {
      const uncounted = {
        part: "settings",
        drops: "",
        backdating: "none",
        counts: "none",
        unit: "days",
      };
      await set(kept);
      await expectRefused(uncounted, changedSince);
      expect(
        await submit({ ...uncounted, drops: `${named},protectedDays` }),
      ).toEqual(saved);
      expect(await entry()).toEqual({
        approval: false,
        backdating: "none",
        counting: { per: "none", unit: "days" },
      });
    },
  );

  it("is refused where another unit would drop Steps unsaid, and saved where it's said", async () => {
    const hourly = {
      ...settingsPart,
      unit: "hours",
      allowance: "160",
      carryOverCap: "40",
    };
    await set(yearly());
    await expectRefused(hourly, changedSince);
    expect(await submit({ ...hourly, drops: "steps" })).toEqual(saved);
    expect(await entry()).toEqual(inHours);
  });
});

describe("the Type's own dialog", () => {
  it("is refused where it would drop Protected days it didn't say it drops", async () => {
    await set(yearly({ steps: undefined, schedulingRules: undefined }));
    const uncounted = {
      part: "settings",
      drops: "",
      backdating: "none",
      counts: "none",
      unit: "days",
    };
    await expectRefused(uncounted, changedSince);
    expect(await submit({ ...uncounted, drops: "protectedDays" })).toEqual(
      saved,
    );
  });

  it("is refused where it would take the layer above's Steps unsaid", async () => {
    await setAbove(yearly());
    // In days with none when the page loaded, in hours since.
    await set(inHours);
    await expectRefused(settingsPart, changedSince);
  });

  it("is refused where it would take the layer above's Cases unsaid", async () => {
    await setAbove(occasion());
    // By Case when the page loaded, one amount since.
    await set(
      occasion({ gives: { allowance: 3, deadline: null, mostBlocks: null } }),
    );
    const byCase = {
      part: "settings",
      drops: "",
      backdating: "none",
      counts: "occasion",
      unit: "days",
      occasionGives: "cases",
    };
    await expectRefused(byCase, changedSince);
    expect(await submit({ ...byCase, takes: "cases" })).toEqual(saved);
    expect(await entry()).toEqual({ ...occasion(), approval: false });
  });

  it("takes the Steps of the layer above in its unit, where only that has them in it", async () => {
    await setAbove(yearly());
    await set(
      yearly({
        ...(inHours.counting as PerLeaveYear),
        steps: { countFrom: "next", list: [{ months: 6, allowance: 9900 }] },
      }),
    );
    expect(
      await submit({ ...settingsPart, drops: "steps", takes: "steps" }),
    ).toEqual(saved);
    expect(await entry()).toEqual(yearly({ allowance: 21 }));
  });

  it("refuses an Allowance the first Step no longer passes", async () => {
    await set(yearly());
    await expectRefused(
      { ...settingsPart, allowance: "26" },
      {
        allowance:
          "Give less than its first Step, 26 days at 1 year, or change its Steps first",
      },
    );
  });
});

describe("a part's own dialog", () => {
  it.each<{
    name: string;
    part: Record<string, string>;
    now: Partial<PerLeaveYear>;
  }>([
    {
      name: "Steps",
      part: { part: "steps", partUnit: "days", steps: "[]" },
      now: { steps: undefined },
    },
    {
      name: "Protected days",
      part: { part: "protectedDays" },
      now: { carryOver: { ...carryOver, protectedBy: [] } },
    },
    {
      name: "Scheduling rules",
      part: { part: "schedulingRules", schedulingRules: "[]" },
      now: { schedulingRules: undefined },
    },
  ])(
    "takes away all the $name, sending none, and nothing else",
    async ({ part, now }) => {
      await set(yearly());
      expect(await submit(part)).toEqual(saved);
      expect(await entry()).toEqual(yearly(now));
    },
  );

  it("refuses a first Step that doesn't pass an Allowance raised since", async () => {
    await set(yearly({ allowance: 28, steps: undefined }));
    await expectRefused(stepsPart, {
      "steps.0": "More than the 28 days before it",
    });
  });
});

it("a form that names no part replaces the whole set, as one open since before there were parts does", async () => {
  await set(yearly());
  const { part, drops, ...whole } = settingsPart;
  expect([part, drops]).toEqual(["settings", ""]);
  expect(await submit({ ...whole, steps: "[]" })).toEqual(saved);
  expect(await entry()).toEqual({
    ...without,
    counting: { ...without.counting, allowance: 21 },
  });
});

describe("checking a part, for a Policy set up in one go", () => {
  it("keeps a draft whose unit is left to the layers above, in hours", async () => {
    await setAbove(inHours);
    const drafted = yearly({
      ...(inHours.counting as PerLeaveYear),
      unit: undefined,
      allowance: 12000,
      schedulingRules,
    });
    const hourly = {
      ...stepsPart,
      partUnit: "hours",
      steps: JSON.stringify([
        { years: "2", months: "0", allowance: "210", allowanceMinutes: "30" },
      ]),
      intent: "check-type",
    };
    const answer = await submit({ ...hourly, draft: JSON.stringify(drafted) });
    expect((answer as { checked?: unknown }).checked).toEqual({
      ...drafted,
      counting: {
        ...drafted.counting,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 24, allowance: 12630 }],
        },
      },
    });
  });

  it("refuses a draft it can't read, rather than leave it out", async () => {
    await setAbove(yearly());
    await expect(
      submit({ ...stepsPart, intent: "check-type", draft: "{}" }),
    ).rejects.toMatchObject({ init: { status: 400 } });
  });

  it("answers the whole set, the part put into the draft, or the layer above where there's none, writing nothing", async () => {
    await setAbove(without);
    const before = await changes();
    const check = (fields: Record<string, string>) =>
      submit({ ...fields, intent: "check-type" });

    expect(
      await check({
        ...stepsPart,
        draft: JSON.stringify(yearly({ accrual: "monthly" })),
      }),
    ).toMatchObject({
      ok: true,
      checked: yearly({ accrual: "monthly", steps: newSteps }),
    });
    expect(
      await check({ ...settingsPart, draft: JSON.stringify(yearly()) }),
    ).toMatchObject({
      ok: true,
      checked: yearly({ allowance: 21 }),
    });
    const fromAbove = await check(stepsPart);
    expect(fromAbove).toMatchObject({ ok: true });
    expect((fromAbove as { checked?: unknown }).checked).toEqual({
      ...without,
      counting: { ...without.counting, steps: newSteps },
    });

    expect(await entry()).toBeUndefined();
    expect(await changes()).toBe(before);
  });
});
