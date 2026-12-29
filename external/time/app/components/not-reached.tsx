import { countryName, isCountry } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";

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
  showsAll = false,
}: {
  listed: readonly ListedPolicy[];
  region: LayerAddress;
  /** The ids of the Types the Region's is to set, or all without it. */
  only?: readonly string[];
  /** Whether every Account shows, however many, rather than scrolling in the note. */
  showsAll?: boolean;
}) {
  const accounts = notReachedBy(listed, region, only);
  if (accounts.length === 0) return null;
  const country = region.country ?? "";
  const wholeCountry = `all of ${inText(isCountry(country) ? countryName(country) : country)}`;
  return (
    <AmberNote label="Accounts it won’t reach">
      <p>
        {only
          ? `The Workers of these Accounts keep these Types as their own Policies for ${wholeCountry} have them:`
          : `Whatever it says of these Types won’t reach the Workers of these Accounts, whose Policies for ${wholeCountry} set them:`}
      </p>
      <ul
        className={cn(
          "mt-1 flex list-disc flex-col gap-0.5 pl-4",
          !showsAll && "max-h-40 overflow-y-auto",
        )}
      >
        {accounts.map((account) => (
          <li key={account.id}>
            {accountOf(account)}: {names(account.types)}
          </li>
        ))}
      </ul>
    </AmberNote>
  );
}
