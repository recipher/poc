import * as balances from "../lib/balances.ts";
import { noYearlyAdditions } from "../lib/yearly-additions.ts";

type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** `entitlementOf` for a Worker with no Yearly additions unless given. */
export const entitlementOf = (
  given: Optional<
    Parameters<typeof balances.entitlementOf>[0],
    "yearlyAdditions"
  >,
) => balances.entitlementOf({ yearlyAdditions: noYearlyAdditions, ...given });

/** `balancesOf`, alike. */
export const balancesOf = (
  given: Optional<Parameters<typeof balances.balancesOf>[0], "yearlyAdditions">,
) => balances.balancesOf({ yearlyAdditions: noYearlyAdditions, ...given });
