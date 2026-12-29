/**
 * Where an Account's Policy for a whole Country sets a Type that one of
 * the Country's Region Policies sets too, and so hides what that says of it
 * (ADR 0121), until the Account's own Policy for that Region sets it. It's
 * pointed out, never refused. Pure and client-safe.
 */
import { depthOf, isAtLayer, type LayerAddress } from "./effective-policy.ts";
import type { Type } from "./policies.ts";

/** A Policy as the list of them gives it, with the Types it sets or withdraws. */
export interface SetTypes extends LayerAddress {
  id: string;
  /** Whether its Account is Archived, so it hides nothing while it is. */
  accountArchived: boolean;
  types: readonly Pick<Type, "id" | "name">[];
}

const isRegions = (policy: LayerAddress) => depthOf(policy) === 2;
const isAccounts = (policy: LayerAddress) => depthOf(policy) === 3;

/** `types` without those `policy`, if there is one, sets. */
const without = <T extends { id: string }>(
  types: readonly T[],
  policy: SetTypes | undefined,
) => types.filter(({ id }) => !policy?.types.some((type) => type.id === id));

/**
 * The Account Policies among `listed` for the whole Country of `region`, a
 * Region Policy or where one would be, that set a Type, each with the Types
 * whose settings there don't reach that Account's Workers: those it sets, but
 * for any the Account's own Policy for the Region sets, as that's what they
 * get. With `only`, the Types with those ids, which the Region's is to set.
 */
export const notReachedBy = <P extends SetTypes>(
  listed: readonly P[],
  region: LayerAddress,
  only?: readonly string[],
): P[] =>
  isRegions(region)
    ? listed
        .filter(
          (policy) =>
            isAccounts(policy) &&
            policy.country === region.country &&
            !policy.accountArchived,
        )
        .map((policy) => {
          const { accountId } = policy;
          const inRegion = listed.find(isAtLayer({ ...region, accountId }));
          const types = without(policy.types, inRegion);
          return {
            ...policy,
            types: only ? types.filter(({ id }) => only.includes(id)) : types,
          };
        })
        .filter(({ types }) => types.length > 0)
    : [];

/**
 * The Types `policy` and another of `listed` both set, one a Region's and
 * the other an Account's that hides what it says of them (`notReachedBy`),
 * by the other. None for a Policy at any other layer.
 */
export function hiddenBetween<P extends SetTypes>(
  listed: readonly P[],
  policy: P,
): { policy: P; types: P["types"] }[] {
  // Each of the others, with the Types an Account's of the two hides.
  const others = isRegions(policy)
    ? notReachedBy(listed, policy).map((account) => ({
        other: listed.find(({ id }) => id === account.id)!,
        hides: account.types,
      }))
    : listed.flatMap((region) =>
        notReachedBy(listed, region)
          .filter(({ id }) => id === policy.id)
          .map(({ types }) => ({ other: region, hides: types })),
      );
  return others.flatMap(({ other, hides }) => {
    const types = other.types.filter(
      ({ id }) =>
        hides.some((type) => type.id === id) &&
        policy.types.some((type) => type.id === id),
    );
    return types.length > 0 ? [{ policy: other, types }] : [];
  });
}

/**
 * The ids of the Types that `account`, an Account's Policy for a whole Country
 * or where one would be, takes from what a Region Policy among `listed` gives
 * its Workers wherever it sets them, and gives back where it stops. None for a
 * Policy at any other layer.
 */
export const replacedBy = (
  listed: readonly SetTypes[],
  account: LayerAddress,
): string[] =>
  isAccounts(account)
    ? listed
        .filter(
          (region) => isRegions(region) && region.country === account.country,
        )
        .flatMap((region) => {
          const { accountId } = account;
          return without(
            region.types,
            listed.find(isAtLayer({ ...region, accountId })),
          ).map(({ id }) => id);
        })
    : [];

/** An Account Policy's Account's name, as the list of Policies gives it. */
export const accountOf = ({ accountName }: { accountName: string | null }) =>
  accountName ?? "Unknown account";

/**
 * The Accounts, by name, whose Policies among `listed` set the Type with
 * `typeId`, so what `region`'s Policy says of it doesn't reach their Workers.
 */
export const accountsSetting = (
  listed: readonly (SetTypes & { accountName: string | null })[],
  region: LayerAddress,
  typeId: string,
) =>
  notReachedBy(listed, region)
    .filter(({ types }) => types.some(({ id }) => id === typeId))
    .map(accountOf);
