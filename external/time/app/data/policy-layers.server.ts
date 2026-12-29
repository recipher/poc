import { byCountryName, type Country } from "@poc/ui/lib/countries";
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  countsPerLeaveYearIn,
  inheritsAmountsUnit,
  isAtLayer,
  type PolicyLayer,
  resolveType,
  stackOf,
  unitIn,
} from "../lib/effective-policy.ts";
import {
  policyName,
  type LeaveYearUnit,
  perYearOf,
  type PolicyEntry,
} from "../lib/policies.ts";
import type { Standing } from "../lib/type-settings/parts.ts";
import { ulid } from "../lib/ulid.ts";
import { readPoliciesInUse, type PolicyRow } from "./policies-in-use.server.ts";
import type {
  HolidaysFloatInto,
  Policy,
  UnitInherited,
} from "./policies-data.ts";

/** A Policy's Country, or nothing for the Default. */
export const countryOf = (policy: Pick<PolicyRow, "country">) =>
  (policy.country as Country | null) ?? undefined;

/**
 * `policy`'s own stack among the Policies in use `policies`, as its page
 * shows it: the Default, its Country's, and itself.
 */
const ownStack = <L extends PolicyLayer>(
  policies: readonly L[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
) =>
  policy.country === null
    ? policies.filter(({ country }) => country === null)
    : stackOf(policies, {
        country: policy.country,
        accountId: policy.accountId,
      });

/** The layers above `policy` in `policies`. */
const layersAbove = (
  policies: readonly PolicyLayer[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
) => {
  const depth = ({ country, accountId }: typeof policy) =>
    country === null ? 0 : accountId === null ? 1 : 2;
  return ownStack(policies, policy).filter(
    (layer) => depth(layer) < depth(policy),
  );
};

/** The unit the layers above `policy` in `policies` come to for the Type with `typeId`. */
export const unitAbove = (
  policies: readonly PolicyLayer[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
  typeId: string,
): LeaveYearUnit => unitIn(layersAbove(policies, policy), typeId);

/**
 * Whether `policy`, among the Policies in use `policies`, itself gives
 * joiners the whole first Leave year of the Type with `typeId` where it
 * comes to monthly Accrual, by its own setting or the layers above.
 */
export function wholeFirstYearMonthlyIn(
  policies: readonly PolicyLayer[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
  typeId: string,
) {
  const stack = ownStack(policies, policy);
  const own = stack.find(isAtLayer(policy))?.entries[typeId];
  const resolved = resolveType(stack, typeId)?.settings;
  return (
    own !== undefined &&
    own !== "withdrawn" &&
    perYearOf(own)?.wholeFirstYear === true &&
    resolved !== undefined &&
    perYearOf(resolved)?.accrual === "monthly"
  );
}

/**
 * What a part of a Type's settings is put into in `policy`, among the
 * Policies in use `policies`: `own`, what it says of the Type, or where it
 * sets none, or withdraws the Type, what the layers above come to; with
 * what they come to whichever it is.
 */
export function standingIn(
  policies: readonly PolicyLayer[],
  policy: Pick<PolicyLayer, "country" | "accountId">,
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

/** Whether `policy` makes Holidays float into the Type with `typeId`. */
export const floatsInto = (policy: Pick<Policy, "holidays">, typeId: string) =>
  policy.holidays?.kind === "floating" && policy.holidays.typeId === typeId;

/**
 * Why `policy`'s Holidays can't float into the Type with `typeId`, read
 * in `trx`: there's no such Type, it's Archived, or it doesn't count
 * against an Entitlement in `policy`'s own stack (`ownStack`). Nothing
 * when they can. The Type is locked, so an Archive, or a write that
 * would stop it counting, waits for this write. It's locked `for no key
 * update`, as a write of a row that refers to it, a Type it protects or
 * Time off, would wait for `for update`, and this may be waiting for that.
 */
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
  return countsPerLeaveYearIn(ownStack(policies, policy), typeId)
    ? undefined
    : ("typeNotCounting" as const);
}

/**
 * The refusal naming `floating`, Policies in use whose Holidays float
 * into a Type, or nothing when there are none, their Accounts' names read
 * in `trx`.
 */
export async function floatIntoRefusal(
  trx: Transaction<DB>,
  floating: Pick<Policy, "country" | "accountId">[],
): Promise<HolidaysFloatInto | undefined> {
  if (floating.length === 0) return undefined;
  return {
    ok: false,
    failure: "holidaysFloatInto",
    policies: await policyNames(trx, floating),
  };
}

/**
 * The names of `policies`, the Default first, then by Country and
 * Account, their Accounts' names read in `trx`.
 */
async function policyNames(
  trx: Transaction<DB>,
  floating: Pick<Policy, "country" | "accountId">[],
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
  const sorted = [...floating].sort(
    (a, b) =>
      Number(a.country !== null) - Number(b.country !== null) ||
      (a.country !== null && b.country !== null
        ? byCountryName(a.country, b.country)
        : 0) ||
      Number(a.accountId !== null) - Number(b.accountId !== null) ||
      (accountOf(a) ?? "").localeCompare(accountOf(b) ?? ""),
  );
  return sorted.map((policy) => policyName(policy, accountOf(policy)));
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
 * stop counting against an Entitlement in their own stacks, where it
 * counted before; else the Policies below that leave its unit to the
 * layers above, whose unit it would change. Nothing when it's neither.
 */
export async function entryRefusal(
  trx: Transaction<DB>,
  before: readonly Policy[],
  policy: Pick<Policy, "id">,
  typeId: string,
  entry: PolicyEntry | undefined,
): Promise<HolidaysFloatInto | UnitInherited | undefined> {
  const after = withEntry(before, policy, typeId, entry);
  const floating = await floatIntoRefusal(
    trx,
    before.filter(
      (other) =>
        floatsInto(other, typeId) &&
        countsPerLeaveYearIn(ownStack(before, other), typeId) &&
        !countsPerLeaveYearIn(ownStack(after, other), typeId),
    ),
  );
  if (floating) return floating;
  const inheriting = before.filter(
    (other) =>
      other.id !== policy.id &&
      inheritsAmountsUnit(other.entries[typeId]) &&
      unitAbove(before, other, typeId) !== unitAbove(after, other, typeId),
  );
  return inheriting.length === 0
    ? undefined
    : {
        ok: false,
        failure: "unitInherited",
        policies: await policyNames(trx, inheriting),
      };
}
