import { Link } from "react-router";

import { BackToSchedules } from "../components/schedule-pay-group-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { requireManagedTeams } from "../lib/legal-entity-access.server";
import {
  bulkGenerationPageAt,
  useScheduleSearch,
} from "../lib/schedule-search";
import {
  bulkGenerationStateWords,
  monthsWords,
  scopeWords,
} from "../lib/schedules/bulk-generation-words";
import { whenFormat } from "../lib/when-format";

import type { Route } from "./+types/schedules-bulk-generations";

export async function loader({ context }: Route.LoaderArgs) {
  const teams = await requireManagedTeams(context);
  return {
    bulkGenerations: await context
      .get(entitiesDataContext)
      .listRecentBulkGenerations({ mine: teams !== "all" }),
  };
}

export function meta() {
  return [{ title: "Recent Bulk generations" }];
}

export default function SchedulesBulkGenerations({
  loaderData: { bulkGenerations },
}: Route.ComponentProps) {
  const search = useScheduleSearch();
  return (
    <article
      aria-labelledby="bulk-generations-heading"
      className="flex max-w-xl flex-col gap-4"
    >
      <header className="flex items-start gap-1">
        <BackToSchedules />
        <h2
          id="bulk-generations-heading"
          className="text-xl leading-9 font-semibold"
        >
          Recent Bulk generations
        </h2>
      </header>
      {bulkGenerations.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No Bulk generations yet.
        </p>
      ) : (
        <ul
          aria-labelledby="bulk-generations-heading"
          className="flex flex-col divide-y text-sm"
        >
          {bulkGenerations.map((each) => (
            <li key={each.id}>
              <Link
                to={bulkGenerationPageAt(each.id, search)}
                className="flex flex-col px-2 py-3 hover:bg-muted/50"
              >
                <span className="font-medium">{scopeWords(each.scope)}</span>
                <span>
                  {monthsWords(each.fromMonth, each.toMonth)} ·{" "}
                  {bulkGenerationStateWords[each.state]}
                </span>
                <span className="text-muted-foreground">
                  {each.startedBy.name}, {whenFormat.format(each.startedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
