import { countryName, isCountry } from "@poc/ui/lib/countries";

import type { Counterparty } from "../data/files.server.ts";

/** What tells a Counterparty from its namesakes: its email, Account and Country. */
export const detailOf = ({
  email,
  account,
  country,
}: Pick<Counterparty, "email" | "account" | "country">): string =>
  [email, account, isCountry(country) ? countryName(country) : country]
    .filter(Boolean)
    .join(" · ");
