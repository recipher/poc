import { countryName, isCountry } from "@poc/ui/lib/countries";

import type { ListedPolicy } from "../data/policies-data";
import {
  isAtLayer,
  isUnderCountrys,
  type LayerAddress,
} from "../lib/effective-policy";
import { atStart, inText, possessive } from "../lib/place-names";

export function CountryTemplateNote({
  layer,
  listed,
  hasTemplate,
}: {
  layer: LayerAddress;
  listed: readonly ListedPolicy[];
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
