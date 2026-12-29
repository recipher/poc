import { countryName, isCountry } from "@poc/ui/lib/countries";

import type { ListedPolicy } from "../data/policies-data";
import type { LayerAddress } from "../lib/effective-policy";
import { accountOf, notReachedBy } from "../lib/hidden-types";
import { AmberNote } from "./policy-dialogs/dialog-parts";
import { inText } from "../lib/place-names";

const names = (named: readonly { name: string }[]) =>
  named.map(({ name }) => name).join(", ");

/**
 * Which Accounts' Workers a Region Policy won't reach, said before it's
 * added: those among `listed` with a Policy for its whole Country, each with
 * the Types that sets, or, with `only`, those of them the Region's is to set.
 * Nothing where there are none, or for a layer that isn't a Region's.
 */
export function NotReachedNote({
  listed,
  region,
  only,
}: {
  listed: readonly ListedPolicy[];
  region: LayerAddress;
  /** The ids of the Types the Region's is to set, or all without it. */
  only?: readonly string[];
}) {
  const accounts = notReachedBy(listed, region).flatMap((policy) => {
    const types = only
      ? policy.types.filter(({ id }) => only.includes(id))
      : policy.types;
    return types.length > 0 ? [{ ...policy, types }] : [];
  });
  if (accounts.length === 0) return null;
  const country = region.country ?? "";
  return (
    <AmberNote label="Accounts it won’t reach">
      <p>
        {only ? "It won’t" : "Whatever it says of these Types won’t"} reach the
        Workers of these Accounts, whose Policies for all of{" "}
        {inText(isCountry(country) ? countryName(country) : country)} set them:
      </p>
      <ul className="mt-1 flex max-h-40 list-disc flex-col gap-0.5 overflow-y-auto pl-4">
        {accounts.map((account) => (
          <li key={account.id}>
            {accountOf(account)}: {names(account.types)}
          </li>
        ))}
      </ul>
    </AmberNote>
  );
}
