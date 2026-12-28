/**
 * Where an Account's Policy for a whole Country sets a Type that one of
 * the Country's Region Policies sets too, and so hides what that says of it
 * (ADR 0121). It's pointed out, never refused. Pure and client-safe.
 */
import { depthOf, type LayerAddress } from "./effective-policy.ts";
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

/**
 * The Account Policies among `listed` for the whole Country of `region`, a
 * Region Policy or where one would be, that set a Type: whatever it says of
 * the Types each sets doesn't reach that Account's Workers.
 */
export const notReachedBy = <P extends SetTypes>(
  listed: readonly P[],
  region: LayerAddress,
): P[] =>
  isRegions(region)
    ? listed.filter(
        (policy) =>
          isAccounts(policy) &&
          policy.country === region.country &&
          !policy.accountArchived &&
          policy.types.length > 0,
      )
    : [];

/**
 * The Types `policy` and another of `listed` both set, one a Region's and
 * the other an Account's that hides what it says of them, by the other. None
 * for a Policy at any other layer.
 */
export function hiddenBetween<P extends SetTypes>(
  listed: readonly P[],
  policy: P,
): { policy: P; types: P["types"] }[] {
  const others = isRegions(policy)
    ? notReachedBy(listed, policy)
    : listed.filter((region) =>
        notReachedBy(listed, region).some(({ id }) => id === policy.id),
      );
  return others.flatMap((other) => {
    const types = other.types.filter(({ id }) =>
      policy.types.some((type) => type.id === id),
    );
    return types.length > 0 ? [{ policy: other, types }] : [];
  });
}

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
