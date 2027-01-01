import { Badge } from "@poc/ui/components/badge";
import { Moment } from "@poc/ui/components/moment";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { Link } from "react-router";

import { BulkGenerationIcon } from "../components/record-icons";
import { entitiesDataContext } from "../data/legal-entities.server";
import { requireManagedTeams } from "../lib/legal-entity-access.server";
import { bulkGenerationNoun } from "../lib/nouns";
import {
  bulkGenerationPageAt,
  useScheduleSearch,
} from "../lib/schedule-search";
import {
  bulkGenerationStateTones,
  bulkGenerationStateWords,
  monthsWords,
  scopeWords,
} from "../lib/schedules/bulk-generation-words";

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
      <h2 id="bulk-generations-heading" className="text-xl font-semibold">
        Recent Bulk generations
      </h2>
      {bulkGenerations.length === 0 ? (
        <NothingYet
          icon={BulkGenerationIcon}
          noun={bulkGenerationNoun}
          line="They appear here once Schedules are generated for more than one Cycle at a time."
        />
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
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{scopeWords(each.scope)}</span>
                  <Badge tone={bulkGenerationStateTones[each.state]}>
                    {bulkGenerationStateWords[each.state]}
                  </Badge>
                </span>
                <span>{monthsWords(each.fromMonth, each.toMonth)}</span>
                <span className="text-muted-foreground">
                  {each.startedBy.name}, <Moment at={each.startedAt} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
