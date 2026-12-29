/**
 * A Type's carry-over rule: its one or two Tiers (ADR 0088), whether a
 * deficit carries, and the Types that protect its days (ADR 0085), a form
 * field for each by `protectorField`.
 */
import { amountValues } from "../amount-values.ts";
import {
  type Cap,
  carryOverExpiryMonths,
  lastsLonger,
  mostProtectedMonths,
  type PerLeaveYear,
  policyMessages as messages,
  type Protector,
  protectorField,
  type Tier,
  type TierNumber,
  tiersFrom,
  unlimited,
} from "../policies.ts";
import { countsEveryDay, heldInMinutes, type Unit } from "../unit-facts.ts";
import { amountRead, isAmount, storedAmount } from "./amounts.ts";
import { ticked, typedAmount } from "./sent.ts";
import type { Fields, Issue, Setting } from "./setting.ts";

export type CarryOverSlice = Pick<PerLeaveYear, "carryOver">;

interface TierRow {
  tier: TierNumber;
  cap: string | null;
  capMinutes: number | null;
  noLimit: boolean;
  expiryMonths: number | null;
}

export interface CarryOverRow {
  carryOverDeficit: boolean;
  /** Its `policy_type_tiers`. */
  tiers: readonly TierRow[];
  /** Its `policy_type_protectors`. */
  protectors: readonly {
    protectorTypeId: string;
    expiryMonths: number | null;
  }[];
}

/** What a Change of a Type that isn't counted per Leave year has always held of it. */
export const noCarryOverChange = {
  carryOverCap: null,
  carryOverExpiryMonths: null,
  carryOverDeficit: false,
} as const;

/** The first Tier of a rule stored without one: it carries nothing. */
const noTier = {
  cap: null,
  capMinutes: null,
  noLimit: false,
  expiryMonths: null,
};

/** How long a Tier's days last, as the form sends it: `never` for good. */
const expiryValue = (months: number | null) =>
  months === null ? "never" : String(months);

/**
 * How long carried days last, as the form sends it: `never`, or a number
 * of months from 1 to 60; `undefined` for anything else. Nothing sent is
 * for good.
 */
function expiryMonthsOf(value: string | undefined) {
  if (value === undefined || value === "never") return null;
  const months = Number(value);
  return (carryOverExpiryMonths as readonly number[]).includes(months)
    ? months
    : undefined;
}

/** As `expiryMonthsOf`, of a protecting Type, which always sends it. */
function protectedMonthsOf(value: string) {
  if (value === "never") return null;
  const months = Number(value);
  return Number.isInteger(months) &&
    months >= 1 &&
    months <= mostProtectedMonths
    ? months
    : undefined;
}

const protectorPrefix = protectorField("");

/** The form's fields for each of `protectedBy`, as `protectorField` names them. */
const protectorValues = (
  protectedBy: readonly Protector[],
): Record<string, string> =>
  Object.fromEntries(
    protectedBy.map(({ typeId, expiryMonths }) => [
      protectorField(typeId),
      expiryMonths === null ? "never" : String(expiryMonths),
    ]),
  );

/** The protecting Types a form ticks, each with how long it keeps the days. */
const protectorsSent = (sent: Fields) =>
  Object.entries(sent).flatMap(([field, expiry]) =>
    field.startsWith(protectorPrefix) && expiry !== undefined
      ? [
          {
            typeId: field.slice(protectorPrefix.length),
            expiryMonths: protectedMonthsOf(expiry),
          },
        ]
      : [],
  );

/** A Tier's form fields, named from `field`: `<field>Cap`, `<field>NoLimit`, `<field>Expiry`. */
const tierValues = (
  field: string,
  { cap, expiryMonths }: Tier,
  unit: Unit,
) => ({
  ...(cap === unlimited
    ? { [`${field}NoLimit`]: "on" }
    : cap === null
      ? {}
      : amountValues(`${field}Cap`, cap, unit)),
  [`${field}Expiry`]: expiryValue(expiryMonths),
});

/** The Tier sent in the fields named from `field`, and how long it lasts if that's one. */
function tierSent(
  sent: Fields,
  field: string,
  unit: Unit | undefined,
  issue: Issue,
): Tier & { lasts: number | null | undefined } {
  const noLimit = ticked(sent, `${field}NoLimit`);
  const cap = typedAmount(sent, `${field}Cap`, unit);
  if (!noLimit && !(isAmount(cap, unit) && cap! > 0)) {
    issue(
      `${field}Cap`,
      countsEveryDay(unit)
        ? messages.carryOverCapCalendarDays
        : heldInMinutes(unit)
          ? messages.carryOverCapHours
          : messages.carryOverCap,
    );
  }
  const lasts = expiryMonthsOf(sent[`${field}Expiry`]);
  if (lasts === undefined) issue(`${field}Expiry`, messages.carryOverExpiry);
  return {
    cap: noLimit ? unlimited : (cap ?? null),
    expiryMonths: lasts ?? null,
    lasts,
  };
}

/** The Tiers a form sends: one that carries nothing unless `carriesOver` is ticked. */
function tiersSent(sent: Fields, unit: Unit | undefined, issue: Issue) {
  if (!ticked(sent, "carriesOver")) return tiersFrom(tierOf(noTier, "days"));
  const { lasts, ...first } = tierSent(sent, "carryOver", unit, issue);
  if (!ticked(sent, "secondTier")) return tiersFrom(first);
  const { lasts: secondLasts, ...second } = tierSent(
    sent,
    "secondTier",
    unit,
    issue,
  );
  if (
    lasts !== undefined &&
    secondLasts !== undefined &&
    !lastsLonger(second, first)
  ) {
    // Filled first, so the order is never in doubt (ADR 0088).
    issue("secondTierExpiry", messages.secondTierLonger);
  }
  return tiersFrom(first, second);
}

const tierOf = (
  { cap, capMinutes, noLimit, expiryMonths }: Omit<TierRow, "tier">,
  unit: Unit,
): Tier => ({
  cap: noLimit ? unlimited : amountRead(unit, cap, capMinutes),
  expiryMonths,
});

/** A cap as a Change holds it, no limit as itself: in hours in `minutes`, `days` then none. */
const changedCap = (cap: Cap, unit: Unit) =>
  cap === unlimited
    ? { days: unlimited, minutes: unlimited }
    : heldInMinutes(unit)
      ? { days: null, minutes: cap }
      : { days: cap, minutes: null };

/** A Tier as a Change holds it. */
const tierChanged = ({
  cap: capDays = null,
  capMinutes = null,
  expiryMonths = null,
}: Record<string, unknown>): Tier => {
  const cap = capMinutes ?? capDays;
  return {
    cap: cap === null ? null : cap === unlimited ? unlimited : Number(cap),
    expiryMonths: expiryMonths === null ? null : Number(expiryMonths),
  };
};

export const carryOverSetting: Setting<CarryOverSlice, CarryOverRow> = {
  form: {
    write({ carryOver: { tiers, deficitCarries, protectedBy } }, unit) {
      const [first, second] = tiers;
      return {
        ...(first.cap !== null && {
          carriesOver: "on",
          ...tierValues("carryOver", first, unit),
          ...(second && {
            secondTier: "on",
            ...tierValues("secondTier", second, unit),
          }),
        }),
        ...(deficitCarries && { deficitCarries: "on" }),
        ...protectorValues(protectedBy),
      };
    },
    read(sent, { unit }, issue) {
      const protectors = protectorsSent(sent);
      if (protectors.some(({ expiryMonths }) => expiryMonths === undefined)) {
        issue("protectedBy", messages.protectedBy);
      }
      return {
        carryOver: {
          tiers: tiersSent(sent, unit, issue),
          deficitCarries: ticked(sent, "deficitCarries"),
          protectedBy: protectors.map(({ typeId, expiryMonths = null }) => ({
            typeId,
            expiryMonths,
          })),
        },
      };
    },
  },
  rows: {
    none: { carryOverDeficit: false, tiers: [], protectors: [] },
    write: ({ carryOver: { tiers, deficitCarries, protectedBy } }, unit) => ({
      carryOverDeficit: deficitCarries,
      tiers: tiers.map(({ cap, expiryMonths }, index) => {
        const { days, minutes } = storedAmount(
          unit,
          cap === unlimited ? null : cap,
        );
        return {
          tier: (index + 1) as TierNumber,
          cap: days,
          capMinutes: minutes,
          noLimit: cap === unlimited,
          expiryMonths,
        };
      }),
      protectors: protectedBy.map(({ typeId, expiryMonths }) => ({
        protectorTypeId: typeId,
        expiryMonths,
      })),
    }),
    read({ carryOverDeficit, tiers, protectors }, unit) {
      const first = tiers.find(({ tier }) => tier === 1) ?? noTier;
      const second = tiers.find(({ tier }) => tier === 2);
      return {
        carryOver: {
          tiers: tiersFrom(tierOf(first, unit), second && tierOf(second, unit)),
          deficitCarries: carryOverDeficit,
          protectedBy: protectors
            .map(({ protectorTypeId, expiryMonths }) => ({
              typeId: protectorTypeId,
              expiryMonths,
            }))
            .sort(byTypeId),
        },
      };
    },
  },
  change: {
    write({ carryOver: { tiers, deficitCarries, protectedBy } }, unit) {
      const [first, second] = tiers;
      const cap = changedCap(first.cap, unit);
      const secondCap = second && changedCap(second.cap, unit);
      return {
        carryOverCap: cap.days,
        ...(heldInMinutes(unit) && { carryOverCapMinutes: cap.minutes }),
        carryOverExpiryMonths: first.expiryMonths,
        carryOverDeficit: deficitCarries,
        // Only a rule with two Tiers has it, so a Change of one with one
        // reads as it did before there were Tiers (ADR 0088).
        ...(secondCap && {
          carryOverSecondTier: {
            cap: secondCap.days,
            ...(heldInMinutes(unit) && { capMinutes: secondCap.minutes }),
            expiryMonths: second.expiryMonths,
          },
        }),
        ...(protectedBy.length > 0 && {
          // By id, as they're read back, so the same ones write nothing.
          protectedBy: protectedBy
            .map(({ typeId, expiryMonths }) => ({ typeId, expiryMonths }))
            .sort(byTypeId),
        }),
      };
    },
    /** One from before carry-over has none of it: it carried nothing and wrote a deficit off. */
    read: ({
      carryOverCap,
      carryOverCapMinutes,
      carryOverExpiryMonths,
      carryOverDeficit,
      carryOverSecondTier,
      protectedBy,
    }) => ({
      carryOver: {
        tiers: tiersFrom(
          tierChanged({
            cap: carryOverCap,
            capMinutes: carryOverCapMinutes,
            expiryMonths: carryOverExpiryMonths,
          }),
          typeof carryOverSecondTier === "object" &&
            carryOverSecondTier !== null
            ? tierChanged(carryOverSecondTier as Record<string, unknown>)
            : undefined,
        ),
        deficitCarries: carryOverDeficit === true,
        protectedBy: protectorsChanged(protectedBy),
      },
    }),
  },
};

function byTypeId(a: Protector, b: Protector) {
  return a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0;
}

/** The protecting Types a Change holds: none in one from before Protected days. */
function protectorsChanged(value: unknown): Protector[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((protector: unknown) => {
    const { typeId, expiryMonths } = (protector ?? {}) as Record<
      string,
      unknown
    >;
    return typeof typeId === "string"
      ? [
          {
            typeId,
            expiryMonths:
              typeof expiryMonths === "number" ? expiryMonths : null,
          },
        ]
      : [];
  });
}
