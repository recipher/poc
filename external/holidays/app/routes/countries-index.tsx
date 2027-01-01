import { GlobeEuropeAfricaIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { countryNoun } from "../lib/noun";

export function meta() {
  return [{ title: "Holidays" }];
}

export default function CountriesIndex() {
  return <NothingChosen icon={GlobeEuropeAfricaIcon} noun={countryNoun} />;
}
