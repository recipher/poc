import {
  ChangesTab,
  countryValue,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { Link, useLocation } from "react-router";

import {
  entitiesDataContext,
  type AccountListing,
} from "../data/legal-entities.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";

import type { Route } from "./+types/legal-entity-changes";

/**
 * A Legal Entity's fields, labelled and in order, as its page shows them.
 * Belongs to, which only the Added Change holds, shows as "Internal" or by
 * the Account's current name in Entities' Copy of `accounts` (its id if the
 * Copy hasn't heard of it).
 */
function fieldsOf(accounts: readonly AccountListing[]) {
  return {
    belongsTo: {
      label: "Belongs to",
      format: (value) =>
        value === "internal"
          ? "Internal"
          : typeof value === "string"
            ? (accounts.find(({ id }) => id === value)?.name ?? value)
            : rawValue(value),
    },
    legalName: { label: "Legal name" },
    country: { label: "Country", format: countryValue },
    registrationNumber: {
      label: "Registration number",
      format: (value) => (value === null ? "None" : rawValue(value)),
    },
    archived: { label: "Archived", format: yesNo },
  } satisfies Record<string, ChangeField>;
}

/**
 * A page of the Legal Entity's History, `changes-page`, and Entities' Copy
 * of Accounts, to name whom it belongs to. Its page 404s for an unknown
 * id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const page = tabPageOf(url.search, "changes-page");
  const [changes, accounts] = await Promise.all([
    entities.listChanges(params.id, { page }),
    entities.listAccounts(),
  ]);
  return { ...changes, accounts };
}

/**
 * The Legal Entity's Changes tab: a page of its History, newest first,
 * Archive and Restore with their Archived field. Its page is
 * `changes-page`, which only its own Pager sets.
 */
export default function LegalEntityChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages, accounts } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fieldsOf(accounts)}
      // Archive and Restore show Archived Yes or No, as Edit shows its fields.
      showArchiveFields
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
