import { ChangesTab, type ChangeField } from "@poc/ui/components/changes-tab";
import { Link, useLocation } from "react-router";

import { accountDataContext, type Account } from "../data/accounts.server";
import { changesPageOf, changesSearchFor, listSearchOf } from "../lib/search";

import type { Route } from "./+types/account-changes";

/**
 * An Account's fields, in the order the Changes tab lists them. Each shows
 * by its key and raw value for now.
 */
const fields = {
  name: {},
  owner: {},
  plan: {},
  status: {},
  country: {},
  seats: {},
  customerSince: {},
  archived: {},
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
