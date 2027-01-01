import { Badge } from "@poc/ui/components/badge";
import { Moment } from "@poc/ui/components/moment";
import { Link } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import type { MilestoneSetVersionMade } from "../lib/milestone-sets";

import type { Route } from "./+types/milestone-set-versions";

export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const versions = await context
    .get(entitiesDataContext)
    .listMilestoneSetVersions(params.id);
  return { versions };
}

function VersionRow({
  id,
  version,
  latest,
}: {
  id: string;
  version: MilestoneSetVersionMade;
  latest: boolean;
}) {
  const search = useMilestoneSetSearch();
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
      <span className="flex flex-wrap items-baseline gap-2">
        <Link
          to={{
            pathname: `${milestoneSetsPath}/${id}/versions/${version.number}`,
            search,
          }}
          className="font-medium underline"
        >
          Version {version.number}
        </Link>
        {latest && <Badge variant="secondary">Latest</Badge>}
        <span className="text-sm text-muted-foreground">
          {version.madeBy.name}
        </span>
        {version.revertedFrom !== null && (
          <span className="text-sm text-muted-foreground before:mr-2 before:content-['·']">
            Reverted from version {version.revertedFrom}
          </span>
        )}
      </span>
      <Moment at={version.madeAt} className="text-sm text-muted-foreground" />
    </li>
  );
}

export default function MilestoneSetVersions({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { versions } = loaderData;
  return (
    <ul aria-label="Versions" className="flex flex-col divide-y">
      {versions.map((version, index) => (
        <VersionRow
          key={version.number}
          id={params.id}
          version={version}
          latest={index === 0}
        />
      ))}
    </ul>
  );
}
