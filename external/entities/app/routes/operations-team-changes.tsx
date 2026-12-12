import {
  ChangesTab,
  countryValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { searchOf } from "@poc/ui/lib/search-string";
import { Link, useLocation } from "react-router";

import { requireAdministrator } from "../lib/administrator.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { tabPageOf } from "../lib/list-search";

import type { Route } from "./+types/operations-team-changes";

/** An Operations team's fields, labelled and in order. */
const fields = {
  name: { label: "Name" },
  country: { label: "Country", format: countryValue },
  region: { label: "Region", format: regionValue },
  archived: { label: "Archived", format: yesNo },
} satisfies Record<string, ChangeField>;

/** A page of the Operations team's History, `changes-page`. */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return context.get(entitiesDataContext).listOperationsTeamChanges(params.id, {
    page: tabPageOf(url.search, "changes-page"),
  });
}

/**
 * The Operations team's Changes tab: a page of its History, newest first,
 * each Change's kind, Author and time, and its fields before and after.
 */
export default function OperationsTeamChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      showArchiveFields
      href={(to) =>
        pathname +
        searchOf(
          new URLSearchParams(to > 1 ? { "changes-page": String(to) } : {}),
        )
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
