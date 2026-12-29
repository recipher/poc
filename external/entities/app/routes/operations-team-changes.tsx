import {
  ChangesTab,
  countryValue,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { Link, useLocation } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { tabPageOf } from "../lib/list-search";
import type { Member } from "../lib/members";
import {
  operationsTeamListSearchOf,
  operationsTeamTabSearchFor,
} from "../lib/operations-team-search";
import { isTeamKind, teamKindNames } from "../lib/operations-teams";

import type { Route } from "./+types/operations-team-changes";

/** An Operations team's fields, labelled and in order. */
const fields = {
  name: { label: "Name" },
  kind: { label: "Team kind", format: kindValue },
  country: { label: "Country", format: countryValue },
  region: { label: "Region", format: regionValue },
  archived: { label: "Archived", format: yesNo },
  members: { label: "Members", format: membersValue },
} satisfies Record<string, ChangeField>;

/** A Team kind as the screens say it. */
function kindValue(value: unknown) {
  return isTeamKind(value) ? teamKindNames[value] : rawValue(value);
}

/** A team's members as a Change holds them: an email to a line, or None. */
function membersValue(value: unknown) {
  if (!Array.isArray(value)) return rawValue(value);
  if (value.length === 0) return "None";
  return (
    <ul className="flex flex-col gap-1">
      {(value as Member[]).map(({ email }) => (
        <li key={email} className="break-all">
          {email}
        </li>
      ))}
    </ul>
  );
}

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
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      showArchiveFields
      href={(to) =>
        pathname +
        operationsTeamTabSearchFor(
          operationsTeamListSearchOf(search),
          "changes-page",
          to,
        )
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
