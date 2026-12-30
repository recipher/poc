// @vitest-environment node
import type { WorkerRecord } from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
  unlimited,
} from "../lib/policies.ts";
import { leaveYearPolicies, today } from "../test/leave-year-policies.ts";
import type { PolicySetup } from "./policies-data.ts";

// Whose Balances change with when a Type's leave can be taken (ADR 0125), as a
// Policy says it before it's saved.

const { policies, idOf, received, annual, typeNamed, policyAt, set, entitled } =
  await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });

const carryOver = {
  ...noCarryOver,
  tiers: [{ cap: unlimited, expiryMonths: 12 }],
} satisfies PerLeaveYear["carryOver"];
const monthly = {
  accrual: "monthly",
  carryOver,
} satisfies Partial<PerLeaveYear>;
const nextYear = {
  ...monthly,
  canBeTaken: "nextYear",
} satisfies Partial<PerLeaveYear>;

const at = <Of extends Country | null>(country: Of) => ({
  country,
  region: null,
  accountId: null,
});
const effect = async (
  country: Country | null,
  typeId: string,
  entry: TypeSettings | "withdrawn" | undefined,
) =>
  (await policies.entitlementEffects(at(country), { typeId, entry }, today))
    .taken[0];
const named = (
  country: Country,
  name: string,
  overrides: Partial<WorkerRecord> = {},
) => received(country, { name, ...overrides });

describe("whose Balances change with when leave can be taken", () => {
  it("names those whose leave stops, or starts, being usable this Leave year, and saves nothing", async () => {
    const typeId = await typeNamed("Maltese annual leave");
    const malta = await policyAt("MT");
    await set(malta, typeId, annual(monthly));
    await named("MT", "Bo Ek");
    await named("MT", "Ada Berg");
    // Neither has any of this Leave year's still to wait for.
    await named("MT", "Left Already", { leavingDate: "2026-03-31" });
    await named("MT", "Not Started", { startDate: "2027-02-01" });
    await named("MT", "Filed Away", { archived: true });
    await named("MT", "Leaving Later", { leavingDate: "2026-09-30" });
    const names = ["Ada Berg", "Bo Ek", "Leaving Later"];

    expect(await effect("MT", typeId, annual(nextYear))).toEqual({
      typeId,
      stops: names,
      starts: [],
    });
    expect((await policies.policyAt(at("MT")))?.entries[typeId]).toEqual(
      annual(monthly),
    );

    await set(malta, typeId, annual(nextYear));
    expect(await effect("MT", typeId, annual(monthly))).toEqual({
      typeId,
      stops: [],
      starts: names,
    });
  });

  it("covers a change that comes with others, and nothing that leaves it as it was", async () => {
    const typeId = await typeNamed("Finnish annual leave");
    const finland = await policyAt("FI");
    const upfront = annual({ ...nextYear, accrual: "upfront" });
    // The choice already made, which means nothing until it's earned.
    await set(finland, typeId, upfront);
    await named("FI", "Aino Koski");
    const stops = { typeId, stops: ["Aino Koski"], starts: [] };
    const starts = { typeId, stops: [], starts: ["Aino Koski"] };

    expect(await effect("FI", typeId, annual(nextYear))).toEqual(stops);
    expect(
      await effect("FI", typeId, annual({ ...nextYear, allowance: 30 })),
    ).toEqual(stops);
    // Given or earned, it's usable this Leave year either way.
    expect(await effect("FI", typeId, annual(monthly))).toBeUndefined();
    expect(
      await effect("FI", typeId, annual({ carryOver, canBeTaken: "asEarned" })),
    ).toBeUndefined();

    await set(finland, typeId, annual(nextYear));
    expect(await effect("FI", typeId, upfront)).toEqual(starts);
    expect(
      await effect("FI", typeId, annual({ ...nextYear, allowance: 30 })),
    ).toBeUndefined();
    // Nobody has any of it left to use, now or later.
    expect(await effect("FI", typeId, undefined)).toBeUndefined();
    expect(await effect("FI", typeId, "withdrawn")).toBeUndefined();
  });

  it("names nobody a lower Policy sets it for, but does one whose lower Policy takes it from here", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual(monthly));
    await set(
      await policyAt("IS"),
      typeId,
      annual({ ...monthly, canBeTaken: "asEarned" }),
    );
    // Leaves both to the Default, or only when it can be taken.
    await set(await policyAt("MC"), typeId, annual({ carryOver }));
    await set(await policyAt("SR"), typeId, annual(monthly));
    // Takes only Accrual from it.
    await set(
      await policyAt("UY"),
      typeId,
      annual({ carryOver, canBeTaken: "nextYear" }),
    );
    await named("IS", "Sets Own");
    await named("MC", "Takes Both");
    await named("SR", "Takes Choice");
    await named("UY", "Takes Accrual");
    const among = (names: readonly string[] = []) =>
      names.filter((name) => /^(Sets|Takes) /.test(name));

    const turnedOn = await effect(null, typeId, annual(nextYear));
    expect(among(turnedOn?.stops)).toEqual(["Takes Both", "Takes Choice"]);

    // Uruguay's was made with the choice, and starts to be earned upfront.
    const upfront = await effect(
      null,
      typeId,
      annual({ carryOver, canBeTaken: "nextYear" }),
    );
    expect(among(upfront?.stops)).toEqual(["Takes Choice"]);
    expect(among(upfront?.starts)).toEqual(["Takes Accrual"]);
  });

  it("covers handing a Type back to the layers above", async () => {
    const typeId = await typeNamed("Handed back leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual(monthly));
    await set(await policyAt("LU"), typeId, annual(nextYear));
    await named("LU", "Handed Back");
    expect(await effect("LU", typeId, undefined)).toEqual({
      typeId,
      stops: [],
      starts: ["Handed Back"],
    });
  });

  it("says it of each Type of a whole Policy set up in one go, and adds nothing", async () => {
    const annualId = await typeNamed("Kenyan annual leave");
    const alike = await typeNamed("Kenyan study leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, annualId, annual());
    await set(byDefault, alike, annual());
    const { id } = await named("KE", "Wanjiru Otieno");
    const added = { id: idOf("T"), name: "Kenyan new leave", family: "leave" };
    const setup = {
      leaveYear: null,
      holidays: null,
      timesheet: null,
      entries: {
        [annualId]: annual(nextYear),
        [alike]: annual(monthly),
        // Nobody had a Balance of it to change.
        [added.id]: annual(nextYear),
      },
      inheritedUnits: {},
      newTypes: [added],
    } as PolicySetup;

    expect(
      (await policies.setupEntitlementEffects(at("KE"), setup, today)).taken,
    ).toEqual([{ typeId: annualId, stops: ["Wanjiru Otieno"], starts: [] }]);
    expect(await policies.policyAt(at("KE"))).toBeUndefined();
    expect((await entitled(id, annualId))?.days).toBe(20);
  });
});
