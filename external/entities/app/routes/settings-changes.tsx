import {
  ChangesTab,
  rawValue,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { countryName } from "@poc/ui/lib/countries";
import { searchOf } from "@poc/ui/lib/search-string";
import { Link } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { tabPageOf } from "../lib/list-search";
import {
  isIsoWeekdays,
  mondayToFriday,
  workingWeekInShort,
} from "../lib/working-weeks";

import type { Route } from "./+types/settings-changes";

/** A Working week Change's one field, its days, in short. */
const fields = {
  days: {
    label: "Working week",
    format: (value) =>
      isIsoWeekdays(value) ? workingWeekInShort(value) : rawValue(value),
  },
} satisfies Record<string, ChangeField>;

/**
 * A page of every Working week's Changes, newest first, `changes-page`,
 * each read as its Country, by name, and its days before and after. A
 * Change that removes its Country is Removed, whatever kind it was
 * recorded as, and its Country goes back to Monday to Friday. A Change
 * that doesn't hold the days before shows only the days after, and one
 * that doesn't change them, its days as they were.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  const { changes, ...pages } = await context
    .get(entitiesDataContext)
    .listWorkingWeekChanges({ page: tabPageOf(url.search, "changes-page") });
  return {
    ...pages,
    changes: changes.map(({ country, before, after, ...change }) => {
      const removed = after.removed === true;
      return {
        ...change,
        // `ChangesTab` shows a kind it doesn't know as it's given.
        kind: removed ? "Removed" : change.kind,
        subject: countryName(country),
        before: before && "days" in before ? { days: before.days } : null,
        after: {
          days: removed ? mondayToFriday : (after.days ?? before?.days),
        },
      };
    }),
  };
}

/**
 * Settings' Changes tab: every Working week's Changes, newest first, each
 * naming its Country and its days before and after, in short.
 */
export default function SettingsChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      href={(to) =>
        "/settings/changes" +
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
