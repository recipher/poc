import { accountFields } from "@poc/events";
import {
  ChangesTab,
  countryValue,
  dateValue,
  isOneOf,
  labelled,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { viewableRecord } from "@poc/fga/react-router.server";
import { Link, useLocation } from "react-router";

import { accountStatuses, plans } from "../../db/values.ts";
import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext, type Account } from "../data/accounts.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";

import type { Route } from "./+types/account-changes";

/**
 * An Account's fields, labelled and in order as `@poc/events` gives them,
 * shown as the page's header shows them, then whether it's Archived.
 */
const fields = {
  ...labelled(accountFields),
  plan: {
    label: accountFields.plan,
    format: (value) =>
      isOneOf(plans, value) ? <PlanBadge plan={value} /> : rawValue(value),
  },
  status: {
    label: accountFields.status,
    format: (value) =>
      isOneOf(accountStatuses, value) ? (
        <StatusBadge status={value} />
      ) : (
        rawValue(value)
      ),
  },
  country: { label: accountFields.country, format: countryValue },
  region: { label: accountFields.region, format: regionValue },
  customerSince: { label: accountFields.customerSince, format: dateValue },
  archived: { label: "Archived", format: yesNo },
} satisfies Record<Exclude<keyof Account, "id">, ChangeField>;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  await viewableRecord(context, `account:${params.id}`);
  const page = tabPageOf(new URL(request.url).search, "changes-page");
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
      href={(to) =>
        pathname + tabSearchFor(listSearchOf(search), "changes-page", to)
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
