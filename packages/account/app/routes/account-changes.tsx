import {
  ChangesTab,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { isCountry } from "@poc/ui/lib/countries";
import { Link, useLocation } from "react-router";

import { accountStatuses, plans } from "../../db/values.ts";
import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext, type Account } from "../data/accounts.server";
import { formatDate, isDate } from "../lib/format";
import { changesPageOf, changesSearchFor, listSearchOf } from "../lib/search";

import type { Route } from "./+types/account-changes";

/** Whether `value` is one of `values`. */
const isOneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
): value is T => (values as readonly unknown[]).includes(value);

/**
 * An Account's fields, in the order the Changes tab lists them, labelled as
 * the form labels them and shown as the Details tab shows them.
 */
const fields = {
  name: { label: "Name" },
  owner: { label: "Owner" },
  plan: {
    label: "Plan",
    format: (value) =>
      isOneOf(plans, value) ? <PlanBadge plan={value} /> : rawValue(value),
  },
  status: {
    label: "Status",
    format: (value) =>
      isOneOf(accountStatuses, value) ? (
        <StatusBadge status={value} />
      ) : (
        rawValue(value)
      ),
  },
  country: {
    label: "Country",
    format: (value) =>
      typeof value === "string" && isCountry(value) ? (
        <CountryWithFlag country={value} />
      ) : (
        rawValue(value)
      ),
  },
  customerSince: {
    label: "Customer since",
    format: (value) =>
      typeof value === "string" && isDate(value)
        ? formatDate(value)
        : rawValue(value),
  },
  seats: { label: "Seats" },
  archived: { label: "Archived", format: yesNo },
} satisfies Record<Exclude<keyof Account, "id">, ChangeField>;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const page = changesPageOf(new URL(request.url).search);
  return context.get(accountDataContext).listChanges(params.id, { page });
}

/**
 * The Account's Changes tab: a page of its History, newest first. Its page
 * is `changes-page`, which only its own Pager sets.
 */
export default function AccountChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) => pathname + changesSearchFor(listSearchOf(search), to)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
