import { PlusIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { Link, redirect } from "react-router";

import { isAdministrator } from "../lib/fga.server";
import { requireLegalEntityView } from "../lib/legal-entity-access.server";
import { OptionalLink } from "../components/optional-link";
import { entitiesDataContext } from "../data/legal-entities.server";
import { payDateStructureInWords } from "../lib/pay-groups";
import { useListSearch } from "../lib/search";
import {
  cyclesOfPayGroupAnchor,
  supplementaryCycleAnchor,
  supplementaryCycleEditOf,
} from "../lib/supplementary-cycles";

import type { Route } from "./+types/legal-entity-supplementary-cycles";

/**
 * The Legal Entity's Pay groups, Archived ones too, as the Pay groups tab
 * lists them, each with its open Supplementary cycles, by name, and
 * whether cycles can be added: only by an Administrator, and not while the
 * Legal Entity is Archived. Whoever sees its Pay groups tab sees this; its
 * Employer of record's Accounts (ADR 0064) go to its Workers tab instead,
 * keeping the search. Its page 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (legalEntity) {
    const { employerOfRecord } = await requireLegalEntityView(context, {
      id: legalEntity.id,
      accountId: legalEntity.belongsTo?.id ?? null,
    });
    if (employerOfRecord) {
      throw redirect(`/entities/${legalEntity.id}/workers${url.search}`);
    }
  }
  const [payGroups, cycles, administrator] = await Promise.all([
    entities.listPayGroups(params.id),
    entities.listSupplementaryCycles(params.id),
    isAdministrator(context),
  ]);
  return {
    // Cycles are added and edited by an Administrator alone, and not while the Legal
    // Entity is Archived.
    editable: administrator && !(legalEntity?.archived ?? false),
    // Milestone sets are an Administrator's alone, so only they get links.
    administrator,
    payGroups: payGroups.map(({ id, name, archived }) => ({
      id,
      name,
      archived,
      cycles: cycles
        .filter((cycle) => cycle.payGroupId === id && !cycle.archived)
        .map((cycle) => ({
          id: cycle.id,
          name: cycle.name,
          pattern: payDateStructureInWords(cycle),
          milestoneSet: cycle.milestoneSet,
        })),
    })),
  };
}

/**
 * The Legal Entity's Supplementary cycles tab, after Pay groups: each Pay
 * group, open ones first, then Archived ones with their badge, its open
 * Supplementary cycles under it, each with its name, its Pay frequency
 * (with its Period start) and Pay date rule in words, and its Milestone
 * set, linking to the set's page for an Administrator; with Edit on each
 * cycle, and Add supplementary cycle, on each open Pay group, should they
 * be editable.
 * Each Pay group's and cycle's id is what links to them go to.
 */
export default function LegalEntitySupplementaryCycles({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { editable, administrator, payGroups } = loaderData;
  const search = useListSearch();
  return (
    <ul aria-label="Supplementary cycles" className="flex flex-col gap-6">
      {payGroups.map((payGroup) => (
        <li
          key={payGroup.id}
          id={cyclesOfPayGroupAnchor(payGroup.id)}
          className="flex flex-col gap-2"
        >
          <div className="flex items-center gap-2">
            <h3 className="font-medium">{payGroup.name}</h3>
            {payGroup.archived && <ArchivedBadge />}
          </div>
          {payGroup.cycles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No supplementary cycle yet.
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-md border">
              {payGroup.cycles.map((cycle) => (
                <li
                  key={cycle.id}
                  id={supplementaryCycleAnchor(cycle.id)}
                  data-cycle
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span data-line className="font-medium">
                      {cycle.name}
                    </span>
                    <span data-line className="text-sm text-muted-foreground">
                      {cycle.pattern}
                    </span>
                    <span data-line className="text-sm text-muted-foreground">
                      Milestone set:{" "}
                      {cycle.milestoneSet ? (
                        <>
                          <OptionalLink
                            to={`/milestones/${cycle.milestoneSet.id}`}
                            linked={administrator}
                          >
                            {cycle.milestoneSet.name}
                          </OptionalLink>
                          {cycle.milestoneSet.archived && " (archived)"}
                        </>
                      ) : (
                        "None"
                      )}
                    </span>
                  </span>
                  {editable && !payGroup.archived && (
                    <Button variant="ghost" size="sm" asChild>
                      <Link
                        to={{
                          pathname: supplementaryCycleEditOf(params.id, {
                            payGroupId: payGroup.id,
                            id: cycle.id,
                          }),
                          search,
                        }}
                        aria-label={`Edit ${cycle.name}`}
                      >
                        Edit
                      </Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editable && !payGroup.archived && (
            <Button variant="outline" size="sm" className="self-start" asChild>
              <Link
                to={{
                  pathname: `/entities/${params.id}/pay-groups/${payGroup.id}/supplementary-cycles/new`,
                  search,
                }}
              >
                <PlusIcon aria-hidden className="size-4" />
                Add supplementary cycle
              </Link>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
