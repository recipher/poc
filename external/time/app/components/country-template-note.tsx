import { countryName, isCountry } from "@poc/ui/lib/countries";

import type { ListedPolicy } from "../data/policies-data";
import {
  isAtLayer,
  isUnderCountrys,
  type LayerAddress,
} from "../lib/effective-policy";
import { atStart, inText, possessive } from "../lib/place-names";

/**
 * That the template of `layer`'s Country can be adopted once a Policy is added
 * at `layer`, a Region's or an Account's: where the Country has one, and its
 * Policy sets nothing or is added with this one (ADR 0121). Nothing elsewhere.
 */
export function CountryTemplateNote({
  layer,
  listed,
  hasTemplate,
}: {
  layer: LayerAddress;
  listed: readonly ListedPolicy[];
  /** Whether the Country has a template. */
  hasTemplate: boolean;
}) {
  const { country } = layer;
  if (
    !hasTemplate ||
    !isUnderCountrys(layer) ||
    !country ||
    !isCountry(country)
  ) {
    return null;
  }
  const there = listed.find(
    isAtLayer({ country, region: null, accountId: null }),
  );
  if (there && !there.empty) return null;
  const name = countryName(country);
  return (
    <p className="text-[13px] text-muted-foreground">
      {there
        ? `The Policy for ${inText(name)} sets nothing yet: ${possessive(name)} template can be adopted from that Policy’s page.`
        : `This adds a Policy for ${inText(name)} too, setting nothing. ${atStart(possessive(name))} template can be adopted afterwards, from that Policy’s page.`}
    </p>
  );
}
