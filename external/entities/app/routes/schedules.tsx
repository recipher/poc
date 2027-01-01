import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { NavLink } from "react-router";

import { PayGroupIcon } from "../components/record-icons";
import { RecordList } from "../components/record-list";
import { entitiesDataContext } from "../data/legal-entities.server";
import { managedTeamsIn } from "../data/legal-entity-access.server";
import { listFilter, managesAny } from "../lib/legal-entity-access.server";
import { payGroupNoun } from "../lib/nouns";
import {
  bulkGenerationsPath,
  scheduleListSearchOf,
  schedulesAddress,
  scheduleSearchFor,
  useOtherPayGroupSearch,
} from "../lib/schedule-search";

import type { Route } from "./+types/schedules";

export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = scheduleListSearchOf(url.search);
  const filter = await listFilter(context);
  const page = await context
    .get(entitiesDataContext)
    .searchSchedules(list.query, { ...list, ...filter });
  return { ...list, ...page, generates: managesAny(managedTeamsIn(filter)) };
}

export function meta() {
  return [{ title: "Schedules" }];
}

export default function Schedules({ loaderData }: Route.ComponentProps) {
  const { legalEntities, pages, total, generates, ...list } = loaderData;

  return (
    <RecordList
      noun={payGroupNoun}
      label="Schedules"
      icon={PayGroupIcon}
      address={schedulesAddress}
      placeholder="Legal name"
      list={list}
      pages={pages}
      total={total}
      // Another Pay group's Cycles are its own, so none are hidden.
      rowSearchFor={(asked) => scheduleSearchFor({ ...asked, hide: [] })}
      notice={generates && <BulkGenerationsLink />}
      line="Pay groups appear here once there’s a Legal Entity to pay from."
      rows={legalEntities.flatMap(({ legalName, country, payGroups }) =>
        payGroups.map((payGroup) => ({
          id: payGroup.id,
          group: legalName,
          title: payGroup.name,
          country,
          details: [<Standing key="standing" {...payGroup} />],
          badges: payGroup.archived && <ArchivedBadge />,
        })),
      )}
    />
  );
}

/** How far a Pay group's Live Schedules run, and what waits for approval. */
function Standing({
  liveTo,
  drafts,
  outOfDate,
}: {
  liveTo: string | null;
  drafts: number;
  outOfDate: number;
}) {
  return (
    <>
      {liveTo ? `Live to ${formatDate(liveTo)}` : "No Live Schedules"}
      {drafts > 0 && ` · ${drafts} ${drafts === 1 ? "Draft" : "Drafts"}`}
      {outOfDate > 0 && (
        <>
          {" · "}
          <span className="text-critical-text">{outOfDate} Out of date</span>
        </>
      )}
    </>
  );
}

function BulkGenerationsLink() {
  const search = useOtherPayGroupSearch();
  return (
    <NavLink
      to={{ pathname: bulkGenerationsPath, search }}
      className={({ isActive }) =>
        cn(
          "border-b px-6 py-2.5 text-sm underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          isActive && "bg-muted font-medium",
        )
      }
    >
      Recent Bulk generations
    </NavLink>
  );
}
