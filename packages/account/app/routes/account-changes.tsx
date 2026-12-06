import {
  ChangesTab,
  countryValue,
  dateValue,
  isOneOf,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { Link, useLocation } from "react-router";

import { accountStatuses, plans } from "../../db/values.ts";
import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext, type Account } from "../data/accounts.server";
import { changesPageOf, changesSearchFor, listSearchOf } from "../lib/search";

import type { Route } from "./+types/account-changes";

/**
 * An Account's fields, in the order the Changes tab lists them, labelled as
 * the form labels them and shown as the Details tab shows them.
 */
const fields = {
  name: { label: "Name" },
  ownerEmail: { label: "Owner email" },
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
  country: { label: "Country", format: countryValue },
  customerSince: { label: "Customer since", format: dateValue },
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
