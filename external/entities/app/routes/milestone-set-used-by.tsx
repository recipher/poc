import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Link } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import type {
  MilestoneSetPayGroup,
  MilestoneSetSupplementaryCycle,
} from "../data/pay-group-milestone-sets.server";
import { milestoneSetListSearchOf } from "../lib/milestone-set-search";
import { payGroupAnchor } from "../lib/pay-groups";
import { schedulesPath } from "../lib/schedule-search";
import { legalEntitiesPath } from "../lib/search";
import {
  supplementaryCycleAnchor,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";

import type { Route } from "./+types/milestone-set-used-by";

/**
 * The Pay groups that use the Milestone set: those that follow it as the
 * default and those that name it, and the Supplementary cycles that name
 * it, the open ones, or, with the list's Show
 * archived, the Archived ones too. Its page 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { archived } = milestoneSetListSearchOf(url.search);
  return context
    .get(entitiesDataContext)
    .listMilestoneSetUsedBy(params.id, { archived });
}

/**
 * A list of Pay groups that use the set, called `label`: each Pay group,
 * linking to its row on its Legal Entity's Pay groups tab, then its Legal
 * Entity, linking to its page, neither keeping this section's query, and
 * Archived ones badged.
 */
function PayGroups({
  label,
  payGroups,
}: {
  label: string;
  payGroups: readonly MilestoneSetPayGroup[];
}) {
  if (payGroups.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <ul aria-label={label} className="flex flex-col divide-y">
        {payGroups.map((payGroup) => (
          <li key={payGroup.id} className="flex items-center gap-1.5 py-2">
            <Link
              to={{
                pathname: `${legalEntitiesPath}/${payGroup.legalEntity.id}`,
                hash: payGroupAnchor(payGroup.id),
              }}
              className="underline"
            >
              {payGroup.name}
            </Link>
            <span className="whitespace-pre text-muted-foreground">
              {" · "}
            </span>
            <Link
              to={`${legalEntitiesPath}/${payGroup.legalEntity.id}`}
              className="truncate text-muted-foreground"
            >
              {payGroup.legalEntity.legalName}
            </Link>
            {payGroup.archived && <ArchivedBadge />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The Supplementary cycles that name the set: each cycle, linking to its
 * row on its Legal Entity's Supplementary cycles tab, then its Pay group
 * and Legal Entity, not keeping this section's query, and Archived ones
 * badged.
 */
function SupplementaryCycles({
  cycles,
}: {
  cycles: readonly MilestoneSetSupplementaryCycle[];
}) {
  if (cycles.length === 0) return null;
  const label = "Supplementary cycles naming it";
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <ul aria-label={label} className="flex flex-col divide-y">
        {cycles.map((cycle) => (
          <li key={cycle.id} className="flex items-center gap-1.5 py-2">
            <Link
              to={{
                pathname: supplementaryCyclesTabOf(cycle.legalEntity.id),
                hash: supplementaryCycleAnchor(cycle.id),
              }}
              className="underline"
            >
              {cycle.name}
            </Link>
            <span className="truncate whitespace-pre text-muted-foreground">
              {` · ${cycle.payGroup.name} · ${cycle.legalEntity.legalName}`}
            </span>
            {cycle.archived && <ArchivedBadge />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The Off-cycles that use the set, naming it or following it as their
 * pool's default: each Off-cycle, linking to its Pay group's Schedules
 * tab, where it shows, then its Pay group and Legal Entity, not keeping
 * this section's query, and Archived ones badged.
 */
function OffCycles({
  offCycles,
}: {
  offCycles: readonly MilestoneSetSupplementaryCycle[];
}) {
  if (offCycles.length === 0) return null;
  const label = "Off-cycles using it";
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <ul aria-label={label} className="flex flex-col divide-y">
        {offCycles.map((offCycle) => (
          <li key={offCycle.id} className="flex items-center gap-1.5 py-2">
            <Link
              to={`${schedulesPath}/${offCycle.payGroup.id}`}
              className="underline"
            >
              {offCycle.name}
            </Link>
            <span className="truncate whitespace-pre text-muted-foreground">
              {` · ${offCycle.payGroup.name} · ${offCycle.legalEntity.legalName}`}
            </span>
            {offCycle.archived && <ArchivedBadge />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A Milestone set's Used by tab, at its page's own address: the Pay groups
 * whose effective set it is (ADR 0051, following ADR 0050's pattern),
 * under "Follow it as the default" and "Name it", each by its Legal
 * Entity's legal name, then the Supplementary cycles naming it and the
 * Off-cycles using it (ADR 0089).
 * A note says so when nothing uses it.
 */
export default function MilestoneSetUsedBy({
  loaderData,
}: Route.ComponentProps) {
  const { following, naming, cycles, offCycles } = loaderData;
  if (
    following.length === 0 &&
    naming.length === 0 &&
    cycles.length === 0 &&
    offCycles.length === 0
  ) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>No pay group uses this milestone set yet.</AlertTitle>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <PayGroups label="Follow it as the default" payGroups={following} />
      <PayGroups label="Name it" payGroups={naming} />
      <SupplementaryCycles cycles={cycles} />
      <OffCycles offCycles={offCycles} />
    </div>
  );
}
