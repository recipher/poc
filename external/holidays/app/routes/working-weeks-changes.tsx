import {
  ChangesTab,
  rawValue,
  type ChangeField,
} from "@poc/ui/patterns/changes-tab";
import { countryName } from "@poc/ui/lib/countries";
import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import { Link } from "react-router";

import { holidaysDataContext } from "../data/holidays.server";
import { changesPageOf, changesSearchFor } from "../lib/search";
import {
  isIsoWeekdays,
  workingWeekInShort,
  workingWeeksChangesPath,
} from "../lib/working-weeks";

import type { Route } from "./+types/working-weeks-changes";

const fields = {
  days: {
    label: "Working week",
    format: (value) =>
      isIsoWeekdays(value) ? workingWeekInShort(value) : rawValue(value),
  },
} satisfies Record<string, ChangeField>;

export async function loader({ url, context }: Route.LoaderArgs) {
  const { changes, ...pages } = await context
    .get(holidaysDataContext)
    .listWorkingWeekChanges({ page: changesPageOf(url.search) });
  return {
    ...pages,
    changes: changes.map(({ country, before, after, ...change }) => ({
      ...change,
      subject: countryName(country),
      before: before && "days" in before ? { days: before.days } : null,
      after: {
        days:
          change.kind === "removed"
            ? mondayToFriday
            : (after.days ?? before?.days),
      },
    })),
  };
}

export default function WorkingWeeksChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages, size, total } = loaderData;

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      size={size}
      total={total}
      fields={fields}
      href={(to) => workingWeeksChangesPath + changesSearchFor("", to)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
