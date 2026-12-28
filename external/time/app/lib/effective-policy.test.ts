// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  effectivePolicy,
  floatingHolidaysTrouble,
  inheritsAmountsUnit,
  inOwnUnit,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
  unitIn,
  type PolicyLayer,
} from "./effective-policy.ts";
import {
  doesNotCount,
  noCarryOver,
  type CarryOverRule,
  type Type,
  type TypeSettings,
} from "./policies.ts";

// The Effective Policy: Default, then the Worker's Country, then
// their Account in that Country, Type by Type.

const annual: Type = {
  id: "annual",
  name: "Annual leave",
  family: "leave",
  archived: false,
};
const sickness: Type = {
  id: "sickness",
  name: "Sickness",
  family: "absence",
  archived: false,
};
const lieu: Type = {
  id: "lieu",
  name: "Time off in lieu",
  family: "leave",
  archived: false,
};
const retired: Type = {
  id: "retired",
  name: "Old leave",
  family: "leave",
  archived: true,
};
const types = [annual, sickness, lieu, retired];

const days = (
  allowance: number,
  carryOver: CarryOverRule = noCarryOver,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver },
});
const sick: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
};

const defaultPolicy: PolicyLayer = {
  id: "default",
  country: null,
  region: null,
  accountId: null,
  leaveYear: { day: 1, month: 1 },
  entries: {
    annual: days(25),
    sickness: sick,
    lieu: days(0),
    retired: days(3),
  },
};
const japan: PolicyLayer = {
  id: "jp",
  country: "JP",
  region: null,
  accountId: null,
  leaveYear: { day: 1, month: 4 },
  entries: { annual: days(10) },
};
const guatemala: PolicyLayer = {
  id: "gt",
  country: "GT",
  region: null,
  accountId: null,
  leaveYear: null,
  entries: { lieu: "withdrawn" },
};
const netherlands: PolicyLayer = {
  id: "nl",
  country: "NL",
  region: null,
  accountId: null,
  leaveYear: null,
  entries: {},
};
const acmeInNetherlands: PolicyLayer = {
  id: "acme-nl",
  country: "NL",
  region: null,
  accountId: "acme",
  leaveYear: { day: 6, month: 4 },
  entries: {
    annual: days(27),
    sickness: { ...sick, backdating: 7 },
  },
};
const acmeInGuatemala: PolicyLayer = {
  id: "acme-gt",
  country: "GT",
  region: null,
  accountId: "acme",
  leaveYear: null,
  entries: { lieu: days(2) },
};
const policies = [
  defaultPolicy,
  japan,
  guatemala,
  netherlands,
  acmeInNetherlands,
  acmeInGuatemala,
];

/** What the Effective Policy offers, by Type id, and from which layer. */
function offered(policy: ReturnType<typeof effectivePolicy>) {
  return Object.fromEntries(
    policy.types.map(({ type, settings, from }) => [
      type.id,
      { settings, from: from.id },
    ]),
  );
}

describe("a Worker's Effective Policy", () => {
  it("is the Default's alone in a Country with no Policy", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "FR", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(policy.stack.map(({ id }) => id)).toEqual(["default"]);
    expect(policy.leaveYear).toEqual({ day: 1, month: 1 });
    expect(offered(policy)).toEqual({
      annual: { settings: days(25), from: "default" },
      sickness: { settings: sick, from: "default" },
      lieu: { settings: days(0), from: "default" },
    });
  });

  it("takes their Country's settings for a Type in place of the Default's, wholly", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "JP", region: null, accountId: null },
      accountArchived: false,
    });

    expect(policy.stack.map(({ id }) => id)).toEqual(["default", "jp"]);
    expect(offered(policy).annual).toEqual({
      settings: days(10),
      from: "jp",
    });
    expect(offered(policy).sickness.from).toBe("default");
    expect(policy.leaveYear).toEqual({ day: 1, month: 4 });
  });

  it("stacks their Account in their own Country on top, with its Leave year", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "NL", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(policy.stack.map(({ id }) => id)).toEqual([
      "default",
      "nl",
      "acme-nl",
    ]);
    expect(offered(policy)).toEqual({
      annual: { settings: days(27), from: "acme-nl" },
      sickness: { settings: { ...sick, backdating: 7 }, from: "acme-nl" },
      lieu: { settings: days(0), from: "default" },
    });
    expect(policy.leaveYear).toEqual({ day: 6, month: 4 });
  });

  it("follows the Worker's own Country, not their Account's elsewhere", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "JP", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(policy.stack.map(({ id }) => id)).toEqual(["default", "jp"]);
  });

  it("has no Account layer for an Unallocated Worker", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "NL", region: null, accountId: null },
      accountArchived: false,
    });

    expect(policy.stack.map(({ id }) => id)).toEqual(["default", "nl"]);
    expect(policy.leaveYear).toEqual({ day: 1, month: 1 });
  });

  it("has no Account layer while the Account is Archived", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "NL", region: null, accountId: "acme" },
      accountArchived: true,
    });

    expect(policy.stack.map(({ id }) => id)).toEqual(["default", "nl"]);
    expect(offered(policy).annual.settings).toEqual(days(25));
  });

  it("drops a Type their Country withdraws", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "GT", region: null, accountId: null },
      accountArchived: false,
    });

    expect(Object.keys(offered(policy))).toEqual(["annual", "sickness"]);
  });

  it("offers a withdrawn Type again where their Account sets it", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "GT", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(offered(policy).lieu).toEqual({
      settings: days(2),
      from: "acme-gt",
    });
  });

  it("offers no Archived Type, whatever a Policy says of it", () => {
    const policy = effectivePolicy({
      policies,
      types,
      worker: { country: "FR", region: null, accountId: null },
      accountArchived: false,
    });

    expect(offered(policy)).not.toHaveProperty("retired");
  });
});

describe("a Type's carry-over rule", () => {
  const capped: CarryOverRule = {
    tiers: [{ cap: 5, expiryMonths: 3 }],
    deficitCarries: false,
    protectedBy: [],
  };
  const ukDefault: PolicyLayer = {
    ...defaultPolicy,
    entries: { annual: days(25, capped) },
  };
  const unitedKingdom: PolicyLayer = {
    id: "gb",
    country: "GB",
    region: null,
    accountId: null,
    leaveYear: null,
    entries: {
      annual: days(25, {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: true,
        protectedBy: [],
      }),
    },
  };
  const acmeInUnitedKingdom: PolicyLayer = {
    id: "acme-gb",
    country: "GB",
    region: null,
    accountId: "acme",
    leaveYear: null,
    entries: { annual: days(30) },
  };

  it("stacks with the rest of the Type's settings, the lowest layer setting the Type setting the rule", () => {
    const policy = effectivePolicy({
      policies: [ukDefault, unitedKingdom, acmeInUnitedKingdom],
      types,
      worker: { country: "GB", region: null, accountId: null },
      accountArchived: false,
    });

    expect(offered(policy).annual).toEqual({
      settings: days(25, {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: true,
        protectedBy: [],
      }),
      from: "gb",
    });
  });

  it("is replaced, nothing carrying, by an Account Policy that sets the Type without one", () => {
    const policy = effectivePolicy({
      policies: [ukDefault, unitedKingdom, acmeInUnitedKingdom],
      types,
      worker: { country: "GB", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(offered(policy).annual.settings.counting).toMatchObject({
      per: "leaveYear",
      carryOver: {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: false,
        protectedBy: [],
      },
    });
  });

  it("is handed back with the Type", () => {
    const handedBack = { ...unitedKingdom, entries: {} };

    expect(resolveType([ukDefault, handedBack], "annual")).toEqual({
      settings: days(25, capped),
      from: ukDefault,
    });
  });
});

describe("resolving a Type down a stack", () => {
  it("is not offered where no layer sets it", () => {
    expect(resolveType([netherlands], "annual")).toBeUndefined();
  });

  it("falls back to the layer above once a layer hands it back", () => {
    const handedBack = { ...japan, entries: {} };

    expect(resolveType([defaultPolicy, handedBack], "annual")).toEqual({
      settings: days(25),
      from: defaultPolicy,
    });
  });

  it("stays withdrawn when the Default stops offering it", () => {
    const notOffered = { ...defaultPolicy, entries: {} };

    expect(resolveType([notOffered, guatemala], "lieu")).toBeUndefined();
    // And when the Default offers it again, the Country still withdraws it.
    expect(resolveType([defaultPolicy, guatemala], "lieu")).toBeUndefined();
  });
});

describe("resolving the Leave year down a stack", () => {
  it("is the nearest layer's that sets one", () => {
    expect(resolveLeaveYear([defaultPolicy, japan, acmeInGuatemala])).toEqual({
      leaveYear: { day: 1, month: 4 },
      from: japan,
    });
  });

  it("is the Default's when nothing below sets one", () => {
    expect(resolveLeaveYear([defaultPolicy, guatemala])).toEqual({
      leaveYear: { day: 1, month: 1 },
      from: defaultPolicy,
    });
  });
});

describe("resolving Holidays down a stack", () => {
  const floating = (typeId: string) => ({ kind: "floating", typeId }) as const;
  const fixed = { kind: "fixed" } as const;

  it("is Fixed, from no layer, where no Policy sets them", () => {
    expect(resolveHolidays([defaultPolicy, japan, acmeInGuatemala])).toEqual({
      holidays: fixed,
      from: undefined,
    });
  });

  it("is the lowest layer's that sets them, Floating under a Fixed Country", () => {
    const fixedJapan = { ...japan, holidays: fixed };
    const floatingAcme = {
      ...acmeInGuatemala,
      country: "JP",
      holidays: floating("annual"),
    };

    expect(resolveHolidays([defaultPolicy, fixedJapan, floatingAcme])).toEqual({
      holidays: floating("annual"),
      from: floatingAcme,
    });
  });

  it("is Fixed under a Floating Country where the Account makes them so", () => {
    const floatingDefault = { ...defaultPolicy, holidays: floating("annual") };
    const floatingNetherlands = {
      ...netherlands,
      holidays: floating("lieu"),
    };
    const fixedAcme = { ...acmeInNetherlands, holidays: fixed };

    expect(
      resolveHolidays([floatingDefault, floatingNetherlands, fixedAcme]),
    ).toEqual({ holidays: fixed, from: fixedAcme });
    expect(resolveHolidays([floatingDefault, floatingNetherlands])).toEqual({
      holidays: floating("lieu"),
      from: floatingNetherlands,
    });
  });

  it("is inherited past a layer that leaves them unset", () => {
    const floatingDefault = { ...defaultPolicy, holidays: floating("annual") };

    expect(
      resolveHolidays([
        floatingDefault,
        japan,
        { ...acmeInGuatemala, holidays: null },
      ]),
    ).toEqual({
      holidays: floating("annual"),
      from: floatingDefault,
    });
  });

  it("is part of a Worker's Effective Policy", () => {
    const floatingAcme = {
      ...acmeInNetherlands,
      holidays: floating("annual"),
    };
    const policy = effectivePolicy({
      policies: [defaultPolicy, netherlands, floatingAcme],
      types,
      worker: { country: "NL", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(policy.holidays).toEqual({
      holidays: floating("annual"),
      from: floatingAcme,
    });
    expect(
      effectivePolicy({
        policies: [defaultPolicy, netherlands, floatingAcme],
        types,
        worker: { country: "NL", region: null, accountId: "acme" },
        accountArchived: true,
      }).holidays,
    ).toEqual({ holidays: fixed, from: undefined });
  });
});

describe("what's wrong with a stack's Floating Holidays", () => {
  const floatingInto = (typeId: string) => ({
    ...defaultPolicy,
    holidays: { kind: "floating", typeId } as const,
  });

  it("is nothing when they're Fixed, or float into a Type that counts", () => {
    expect(floatingHolidaysTrouble([defaultPolicy, japan])).toBeUndefined();
    expect(
      floatingHolidaysTrouble([floatingInto("annual"), japan]),
    ).toBeUndefined();
    // An Allowance of none still counts.
    expect(floatingHolidaysTrouble([floatingInto("lieu")])).toBeUndefined();
  });

  it("is that a lower layer withdraws the Type", () => {
    expect(floatingHolidaysTrouble([floatingInto("lieu"), guatemala])).toBe(
      "withdrawn",
    );
  });

  it("is that the Type doesn't count against an Entitlement, or isn't offered", () => {
    expect(floatingHolidaysTrouble([floatingInto("sickness")])).toBe(
      "notCounting",
    );
    expect(
      floatingHolidaysTrouble([{ ...floatingInto("annual"), entries: {} }]),
    ).toBe("notOffered");
  });

  it("is that the Type counts in calendar days", () => {
    const policy = floatingInto("annual");
    expect(
      floatingHolidaysTrouble([
        {
          ...policy,
          entries: {
            annual: {
              approval: true,
              backdating: "none",
              counting: {
                per: "leaveYear",
                unit: "calendarDays",
                allowance: 30,
                carryOver: noCarryOver,
              },
            },
          },
        },
      ]),
    ).toBe("countsCalendarDays");
  });
});

describe("resolving the Timesheet down a stack", () => {
  const off = { state: "off" } as const;
  const optional = { state: "optional" } as const;
  const required = (from: string) => ({ state: "required", from }) as const;

  it("is Off, from no layer, where no Policy sets it", () => {
    expect(resolveTimesheet([defaultPolicy, japan])).toEqual({
      timesheet: off,
      from: undefined,
    });
  });

  it("is the lowest layer's that sets it, with its Required date", () => {
    const offDefault = { ...defaultPolicy, timesheet: off };
    const requiredNetherlands = {
      ...netherlands,
      timesheet: required("2027-01-04"),
    };

    expect(resolveTimesheet([offDefault, requiredNetherlands])).toEqual({
      timesheet: required("2027-01-04"),
      from: requiredNetherlands,
    });
  });

  it("inherits the state and its date past a layer that leaves it blank", () => {
    const requiredDefault = {
      ...defaultPolicy,
      timesheet: required("2026-11-02"),
    };

    expect(
      resolveTimesheet([
        requiredDefault,
        { ...netherlands, timesheet: null },
        acmeInNetherlands,
      ]),
    ).toEqual({ timesheet: required("2026-11-02"), from: requiredDefault });
  });

  it("lets an Account raise its Country's setting", () => {
    const optionalNetherlands = { ...netherlands, timesheet: optional };
    const requiredAcme = {
      ...acmeInNetherlands,
      timesheet: required("2027-02-01"),
    };

    expect(
      resolveTimesheet([defaultPolicy, optionalNetherlands, requiredAcme]),
    ).toEqual({ timesheet: required("2027-02-01"), from: requiredAcme });
  });

  it("lifts an Account lower than its Country to the Country's, date and all", () => {
    const requiredNetherlands = {
      ...netherlands,
      timesheet: required("2027-01-04"),
    };

    for (const lower of [off, optional]) {
      expect(
        resolveTimesheet([
          defaultPolicy,
          requiredNetherlands,
          { ...acmeInNetherlands, timesheet: lower },
        ]),
      ).toEqual({
        timesheet: required("2027-01-04"),
        from: requiredNetherlands,
      });
    }
  });

  it("lifts an Account lower than what its Country inherits from the Default", () => {
    const optionalDefault = { ...defaultPolicy, timesheet: optional };

    expect(
      resolveTimesheet([
        optionalDefault,
        netherlands,
        { ...acmeInNetherlands, timesheet: off },
      ]),
    ).toEqual({ timesheet: optional, from: optionalDefault });
  });

  it("lets a Country lower the Default's", () => {
    const requiredDefault = {
      ...defaultPolicy,
      timesheet: required("2026-11-02"),
    };
    const offBrazil = { ...netherlands, country: "BR", timesheet: off };

    expect(resolveTimesheet([requiredDefault, offBrazil])).toEqual({
      timesheet: off,
      from: offBrazil,
    });
  });

  it("is part of a Worker's Effective Policy", () => {
    const optionalNetherlands = { ...netherlands, timesheet: optional };
    const policy = effectivePolicy({
      policies: [defaultPolicy, optionalNetherlands, acmeInNetherlands],
      types,
      worker: { country: "NL", region: null, accountId: "acme" },
      accountArchived: false,
    });

    expect(policy.timesheet).toEqual({
      timesheet: optional,
      from: optionalNetherlands,
    });
  });
});

describe("the unit a Policy's amounts are in", () => {
  const rolling: TypeSettings = {
    approval: true,
    backdating: "none",
    counting: {
      per: "rolling",
      allowance: 5,
      length: { count: 12, unit: "months" },
      runs: "backward",
      proRate: true,
    },
  };
  const inHours: TypeSettings = {
    ...days(10200),
    counting: {
      per: "leaveYear",
      unit: "hours",
      allowance: 10200,
      carryOver: noCarryOver,
    },
  };

  it("is left to the layers above only by an entry with amounts and no unit", () => {
    expect(inheritsAmountsUnit(days(25))).toBe(true);
    expect(inheritsAmountsUnit(rolling)).toBe(true);
    expect(inheritsAmountsUnit(inHours)).toBe(false);
    expect(inheritsAmountsUnit(sick)).toBe(false);
    expect(inheritsAmountsUnit("withdrawn")).toBe(false);
    expect(inheritsAmountsUnit(undefined)).toBe(false);
  });

  it("is what the layers above come to: days where they say none, or offer it nowhere", () => {
    const hoursDefault = { ...defaultPolicy, entries: { annual: inHours } };
    const leftToIt = { ...japan, entries: { annual: days(9600) } };
    const withdrawing: PolicyLayer = {
      ...japan,
      entries: { annual: "withdrawn" },
    };

    expect(unitIn([hoursDefault], "annual")).toBe("hours");
    expect(unitIn([hoursDefault, leftToIt], "annual")).toBe("hours");
    expect(unitIn([hoursDefault, withdrawing], "annual")).toBe("days");
    expect(unitIn([hoursDefault], "sickness")).toBe("days");
    expect(unitIn([defaultPolicy], "annual")).toBe("days");
  });

  it("is set on an entry that leaves it to them, any other staying as it is", () => {
    expect(inOwnUnit(days(10200), "hours")).toEqual(inHours);
    expect(inOwnUnit(rolling, "hours")).toEqual({
      ...rolling,
      counting: { ...rolling.counting, unit: "hours" },
    });
    expect(inOwnUnit(inHours, "days")).toBe(inHours);
    expect(inOwnUnit(sick, "hours")).toBe(sick);
    expect(inOwnUnit("withdrawn", "hours")).toBe("withdrawn");
  });
});

describe("the five layers", () => {
  const leaveOf = (
    allowance: number,
    more: Partial<Extract<TypeSettings["counting"], { per: "leaveYear" }>> = {},
  ): TypeSettings => ({
    ...days(allowance),
    counting: {
      per: "leaveYear",
      allowance,
      carryOver: noCarryOver,
      ...more,
    },
  });
  const layer = (
    id: string,
    at: { country?: string; region?: string; accountId?: string },
    entries: PolicyLayer["entries"],
    more: Partial<PolicyLayer> = {},
  ): PolicyLayer => ({
    id,
    country: at.country ?? null,
    region: at.region ?? null,
    accountId: at.accountId ?? null,
    leaveYear: null,
    entries,
    ...more,
  });
  const us = { country: "US" };
  const california = { ...us, region: "US-CA" };
  const acmeUs = { ...us, accountId: "acme" };
  const acmeCalifornia = { ...california, accountId: "acme" };
  const everyLayer = {
    default: layer("default", {}, { annual: days(1) }, defaultPolicy),
    us: layer("us", us, { annual: days(2) }),
    california: layer("ca", california, { annual: days(3) }),
    acme: layer("acme", acmeUs, { annual: days(4) }),
    acmeCalifornia: layer("acme-ca", acmeCalifornia, { annual: days(5) }),
  };
  // Never in order, as a read gives them in none.
  const inUse = (...layers: PolicyLayer[]) => [
    layer("nv", { ...us, region: "US-NV" }, { annual: days(9) }),
    layer("acme-nv", { ...acmeUs, region: "US-NV" }, { annual: days(9) }),
    layer("cobalt-ca", { ...california, accountId: "cobalt" }, {}),
    ...[...layers].reverse(),
  ];
  const ada = { country: "US", region: "US-CA", accountId: "acme" };
  const policyOf = (
    policies: PolicyLayer[],
    worker: {
      country: string;
      region: string | null;
      accountId: string | null;
    },
    accountArchived = false,
  ) => effectivePolicy({ policies, types, worker, accountArchived });

  it("are the Default, Country, Region, Account, and the Account's for the Region", () => {
    const { stack } = policyOf(inUse(...Object.values(everyLayer)), ada);

    expect(stack.map(({ id }) => id)).toEqual([
      "default",
      "us",
      "ca",
      "acme",
      "acme-ca",
    ]);
  });

  it("each win over those before", () => {
    const layers = Object.values(everyLayer);

    const won = layers.map(
      (_, at) =>
        offered(policyOf(inUse(...layers.slice(0, at + 1)), ada)).annual,
    );

    expect(won.map((annual) => annual!.from)).toEqual([
      "default",
      "us",
      "ca",
      "acme",
      "acme-ca",
    ]);
    expect(won[4]!.settings).toEqual(days(5));
  });

  it("are the Country's alone for a Worker with no Region, and no Account's for one Unallocated or whose Account is Archived", () => {
    const policies = inUse(...Object.values(everyLayer));
    const ids = (...of: [typeof ada | object, boolean?]) =>
      policyOf(policies, { ...ada, ...of[0] }, of[1]).stack.map(({ id }) => id);

    expect(ids({ region: null })).toEqual(["default", "us", "acme"]);
    expect(ids({ accountId: null })).toEqual(["default", "us", "ca"]);
    expect(ids({}, true)).toEqual(["default", "us", "ca"]);
    expect(ids({ region: null, accountId: null })).toEqual(["default", "us"]);
  });

  it("let a Region withdraw a Type its Country offers, and an Account bring it back", () => {
    const withdrawing = layer("ca", california, { annual: "withdrawn" });
    const { us, acme, default: top } = everyLayer;

    expect(
      offered(policyOf(inUse(top, us, withdrawing), ada)),
    ).not.toHaveProperty("annual");
    expect(
      offered(policyOf(inUse(top, us, withdrawing, acme), ada)).annual,
    ).toMatchObject({ from: "acme" });
  });

  it("have a Region leave a part to its Country, and an Account's for the Region to the Account's", () => {
    const { default: top } = everyLayer;
    const monthly = layer("us", us, {
      annual: leaveOf(960, { unit: "hours", accrual: "monthly" }),
    });
    const region = layer("ca", california, { annual: leaveOf(1200) });
    const account = layer("acme", acmeUs, {
      annual: leaveOf(1400, { accrual: "upfront" }),
    });
    const both = layer("acme-ca", acmeCalifornia, { annual: leaveOf(1500) });

    expect(
      offered(policyOf(inUse(top, monthly, region), ada)).annual!.settings
        .counting,
    ).toMatchObject({ allowance: 1200, unit: "hours", accrual: "monthly" });
    expect(
      offered(policyOf(inUse(top, monthly, region, account, both), ada)).annual!
        .settings.counting,
    ).toMatchObject({ allowance: 1500, unit: "hours", accrual: "upfront" });
  });

  it("have an Account's for the whole Country hide all a Region says, leaving what it doesn't say to the Country", () => {
    const { default: top, us } = everyLayer;
    const region = layer("ca", california, {
      annual: leaveOf(4800, {
        unit: "hours",
        accrual: "monthly",
        proRate: false,
      }),
    });
    const account = layer("acme", acmeUs, { annual: leaveOf(20) });
    const policies = inUse(top, us, region, account);

    expect(offered(policyOf(policies, ada)).annual!.settings).toEqual(
      leaveOf(20),
    );
    expect(offered(policyOf(policies, ada)).annual!.settings).toEqual(
      offered(policyOf(policies, { ...ada, region: null })).annual!.settings,
    );
  });

  it("have an Account's Timesheet raise its Region's, never lower it", () => {
    const { default: top } = everyLayer;
    const region = layer(
      "ca",
      california,
      {},
      { timesheet: { state: "optional" } },
    );
    const off = layer("acme", acmeUs, {}, { timesheet: { state: "off" } });

    expect(policyOf(inUse(top, region, off), ada).timesheet).toMatchObject({
      timesheet: { state: "optional" },
      from: { id: "ca" },
    });
  });

  it("take the rest from the last that says it", () => {
    const { default: top } = everyLayer;
    const says = (
      month: number,
      standardDay: number,
      daysAWeek: number,
    ): Partial<PolicyLayer> => ({
      leaveYear: { day: 1, month },
      standardDay,
      fullTimeWeek: { days: daysAWeek, minutes: 480 },
      holidays: { kind: "floating", typeId: "annual" },
    });
    const region = layer("ca", california, {}, says(4, 420, 4));
    const account = layer(
      "acme",
      acmeUs,
      {},
      { leaveYear: { day: 1, month: 7 } },
    );

    const policy = policyOf(inUse(top, region, account), ada);

    expect(policy.leaveYear).toEqual({ day: 1, month: 7 });
    expect(policy.standardDay).toMatchObject({
      minutes: 420,
      from: { id: "ca" },
    });
    expect(policy.fullTimeWeek.from?.id).toBe("ca");
    expect(policy.holidays.from?.id).toBe("ca");
  });
});
