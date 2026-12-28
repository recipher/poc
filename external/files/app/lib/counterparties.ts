import { countryName, isCountry } from "@poc/ui/lib/countries";

import type { Counterparty } from "../data/files.server";

/** What tells a Counterparty from its namesakes: its email, Account and Country. */
export const detailOf = ({ email, account, country }: Counterparty): string =>
  [email, account, isCountry(country) ? countryName(country) : country]
    .filter(Boolean)
    .join(" · ");
