/**
 * Where an Account's Policy for a whole Country sets a Type that one of
 * the Country's Region Policies sets too, and so hides what that says of it
 * (ADR 0121), until the Account's own Policy for that Region sets it. It's
 * pointed out, never refused. Pure and client-safe.
 */
import {
  isAccountsForCountry,
  isAtLayer,
  isRegions,
  type LayerAddress,
} from "./effective-policy.ts";
import type { Type } from "./policies.ts";

export interface SetTypes extends LayerAddress {
  id: string;
  /** Whether its Account is Archived, so it hides nothing while it is. */
  accountArchived: boolean;
  types: readonly Pick<Type, "id" | "name">[];
}

const without = <T extends { id: string }>(
  types: readonly T[],
  policy: SetTypes | undefined,
) => types.filter(({ id }) => !policy?.types.some((type) => type.id === id));

export const notReachedBy = <P extends SetTypes>(
  listed: readonly P[],
  region: LayerAddress,
  only?: readonly string[],
): P[] =>
  isRegions(region)
    ? listed
        .filter(
          (policy) =>
            isAccountsForCountry(policy) &&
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

export function hiddenBetween<P extends SetTypes>(
  listed: readonly P[],
  policy: P,
): { policy: P; types: P["types"] }[] {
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

export const replacedBy = (
  listed: readonly SetTypes[],
  account: LayerAddress,
): string[] =>
  isAccountsForCountry(account)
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

export const accountOf = ({ accountName }: { accountName: string | null }) =>
  accountName ?? "Unknown Account";

export const accountsSetting = (
  listed: readonly (SetTypes & { accountName: string | null })[],
  region: LayerAddress,
  typeId: string,
) =>
  notReachedBy(listed, region)
    .filter(({ types }) => types.some(({ id }) => id === typeId))
    .map(accountOf);
