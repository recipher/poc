import { byCountryName, type Country } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  countsPerLeaveYearIn,
  depthOf,
  inheritsAmountsUnit,
  isAtLayer,
  losesLeaveIn,
  type LayerAddress,
  type PolicyLayer,
  resolveType,
  stackOf,
  unitIn,
} from "../lib/effective-policy.ts";
import {
  policyName,
  type LeaveYearUnit,
  type PerLeaveYear,
  perYearOf,
  type PolicyEntry,
} from "../lib/policies.ts";
import type { Standing } from "../lib/type-settings/parts.ts";
import { ulid } from "../lib/ulid.ts";
import { readPoliciesInUse, type PolicyRow } from "./policies-in-use.server.ts";
import type {
  CarryOverTooSmall,
  HolidaysFloatInto,
  Policy,
  UnitInherited,
} from "./policies-data.ts";

export const countryOf = (policy: Pick<PolicyRow, "country">) =>
  (policy.country as Country | null) ?? undefined;

const ownStack = <L extends PolicyLayer>(
  policies: readonly L[],
  policy: LayerAddress,
) =>
  policy.country === null
    ? policies.filter(({ country }) => country === null)
    : stackOf(policies, {
        country: policy.country,
        region: policy.region,
        accountId: policy.accountId,
      });

const stacksOf = <L extends PolicyLayer>(
  policies: readonly L[],
  policy: LayerAddress,
): L[][] => [
  ownStack(policies, policy),
  ...(policy.country !== null &&
  policy.accountId !== null &&
  policy.region === null
    ? policies
        .filter(
          ({ country, region, accountId }) =>
            country === policy.country && region !== null && accountId === null,
        )
        .map(({ region }) =>
          stackOf(policies, {
            country: policy.country!,
            region,
            accountId: policy.accountId,
          }).filter((layer) => depthOf(layer) <= depthOf(policy)),
        )
    : []),
];

export const layersAbove = <L extends PolicyLayer>(
  policies: readonly L[],
  policy: LayerAddress,
): L[] =>
  ownStack(policies, policy).filter(
    (layer) => depthOf(layer) < depthOf(policy),
  );

export const unitAbove = (
  policies: readonly PolicyLayer[],
  policy: LayerAddress,
  typeId: string,
): LeaveYearUnit => unitIn(layersAbove(policies, policy), typeId);

/** Whether `policy` itself sets what only an Allowance given upfront has, and earns it monthly. */
const monthlyThough =
  (sets: (own: PerLeaveYear) => boolean) =>
  (
    policies: readonly PolicyLayer[],
    policy: LayerAddress,
    typeId: string,
  ): boolean => {
    const stack = ownStack(policies, policy);
    const own = stack.find(isAtLayer(policy))?.entries[typeId];
    const perYear = own && own !== "withdrawn" ? perYearOf(own) : undefined;
    const resolved = resolveType(stack, typeId)?.settings;
    return (
      perYear !== undefined &&
      sets(perYear) &&
      resolved !== undefined &&
      perYearOf(resolved)?.accrual === "monthly"
    );
  };

export const wholeFirstYearMonthlyIn = monthlyThough(
  ({ wholeFirstYear }) => wholeFirstYear === true,
);

export const firstYearByMonthMonthlyIn = monthlyThough(
  ({ firstYearByMonth }) => firstYearByMonth !== undefined,
);

export const wholeLastYearMonthlyIn = monthlyThough(
  ({ wholeLastYearFrom = null }) =>
    wholeLastYearFrom !== null && wholeLastYearFrom !== "off",
);

export function standingIn(
  policies: readonly PolicyLayer[],
  policy: LayerAddress,
  typeId: string,
  own: PolicyEntry | undefined,
): Standing {
  const layers = layersAbove(policies, policy);
  const above = resolveType(layers, typeId)?.settings;
  return {
    settings: own === undefined || own === "withdrawn" ? above : own,
    above,
    inherited: unitIn(layers, typeId),
  };
}

export const floatsInto = (policy: Pick<Policy, "holidays">, typeId: string) =>
  policy.holidays?.kind === "floating" && policy.holidays.typeId === typeId;

export async function floatingRefusal(
  trx: Transaction<DB>,
  policy: PolicyRow,
  typeId: string,
) {
  const type = ulid.test(typeId)
    ? await trx
        .selectFrom("types")
        .select("archived")
        .where("id", "=", typeId)
        .forNoKeyUpdate()
        .executeTakeFirst()
    : undefined;
  if (!type) return "typeNotFound" as const;
  if (type.archived) return "typeArchived" as const;
  const policies = await readPoliciesInUse(trx, countryOf(policy));
  return stacksOf(policies, policy).every((stack) =>
    countsPerLeaveYearIn(stack, typeId),
  )
    ? undefined
    : ("typeNotCounting" as const);
}

export async function floatIntoRefusal(
  trx: Transaction<DB>,
  floating: LayerAddress<Country | null>[],
): Promise<HolidaysFloatInto | undefined> {
  if (floating.length === 0) return undefined;
  return {
    ok: false,
    failure: "holidaysFloatInto",
    policies: await policyNames(trx, floating),
  };
}

export const inListOrder = <L extends LayerAddress<Country | null>>(
  policies: readonly L[],
  accountOf: (policy: L) => string | null,
): L[] =>
  [...policies].sort(
    (a, b) =>
      Number(a.country !== null) - Number(b.country !== null) ||
      (a.country !== null && b.country !== null
        ? byCountryName(a.country, b.country)
        : 0) ||
      listGroup(a) - listGroup(b) ||
      (accountOf(a) ?? "").localeCompare(accountOf(b) ?? "") ||
      (a.accountId ?? "").localeCompare(b.accountId ?? "") ||
      regionOrder(a).localeCompare(regionOrder(b)),
  );

const listGroup = ({ region, accountId }: LayerAddress) =>
  accountId !== null ? 1 : region === null ? 0 : 2;

const regionOrder = ({ region }: LayerAddress) =>
  region === null ? "" : `${regionName(region)} ${region}`;

/**
 * The names of `policies`, in the order of their list (`inListOrder`), their Accounts' names read in `trx`.
 */
async function policyNames(
  trx: Transaction<DB>,
  floating: LayerAddress<Country | null>[],
) {
  const accountIds = floating.flatMap(({ accountId }) =>
    accountId === null ? [] : [accountId],
  );
  const accounts = new Map(
    accountIds.length === 0
      ? []
      : (
          await trx
            .selectFrom("accountCopies")
            .select(["id", "name"])
            .where("id", "in", accountIds)
            .execute()
        ).map(({ id, name }) => [id, name]),
  );
  const accountOf = ({ accountId }: { accountId: string | null }) =>
    accountId === null ? null : (accounts.get(accountId) ?? null);
  return inListOrder(floating, accountOf).map((policy) =>
    policyName(policy, accountOf(policy)),
  );
}

/** The Policies in use `before`, with `entry`, or nothing, for the Type with `typeId` in `policy`. */
export const withEntry = (
  before: readonly Policy[],
  policy: Pick<Policy, "id">,
  typeId: string,
  entry: PolicyEntry | undefined,
): Policy[] =>
  before.map((other) =>
    other.id === policy.id
      ? {
          ...other,
          entries: Object.fromEntries([
            ...Object.entries(other.entries).filter(([id]) => id !== typeId),
            ...(entry === undefined ? [] : [[typeId, entry] as const]),
          ]),
        }
      : other,
  );

/**
 * Why writing `entry`, or nothing to clear it, for the Type with
 * `typeId` in `policy` is refused, given the Policies in use `before`,
 * read in `trx`: the Policies whose Holidays float into it where it would
 * stop counting against an Entitlement in a stack they're in, where it
 * counted before; else the Policies below that leave its unit to the
 * layers above, whose unit it would change; else the Policies, itself or
 * below, whose leave taken only from the next Leave year their Carry-over would
 * no longer keep. Nothing when it's none of them.
 */
export async function entryRefusal(
  trx: Transaction<DB>,
  before: readonly Policy[],
  policy: Pick<Policy, "id">,
  typeId: string,
  entry: PolicyEntry | undefined,
): Promise<HolidaysFloatInto | UnitInherited | CarryOverTooSmall | undefined> {
  const after = withEntry(before, policy, typeId, entry);
  // The same stacks before and after, as writing an entry adds no Policy.
  const stopsCounting = (other: Policy) => {
    const stacksAfter = stacksOf(after, other);
    return stacksOf(before, other).some(
      (stack, at) =>
        countsPerLeaveYearIn(stack, typeId) &&
        !countsPerLeaveYearIn(stacksAfter[at]!, typeId),
    );
  };
  const floating = await floatIntoRefusal(
    trx,
    before.filter((other) => floatsInto(other, typeId) && stopsCounting(other)),
  );
  if (floating) return floating;
  const inheriting = before.filter(
    (other) =>
      other.id !== policy.id &&
      inheritsAmountsUnit(other.entries[typeId]) &&
      unitAbove(before, other, typeId) !== unitAbove(after, other, typeId),
  );
  if (inheriting.length > 0) {
    return {
      ok: false,
      failure: "unitInherited",
      policies: await policyNames(trx, inheriting),
    };
  }
  const losing = before.filter((other) => {
    if (other.id !== policy.id && other.entries[typeId] === undefined) {
      return false;
    }
    const stacksBefore = stacksOf(before, other);
    return stacksOf(after, other).some(
      (stack, at) =>
        losesLeaveIn(stack, typeId) && !losesLeaveIn(stacksBefore[at]!, typeId),
    );
  });
  if (losing.length === 0) return undefined;
  const itself = losing.some(({ id }) => id === policy.id);
  return {
    ok: false,
    failure: "carryOverTooSmall",
    policies: itself ? [] : await policyNames(trx, losing),
  };
}
