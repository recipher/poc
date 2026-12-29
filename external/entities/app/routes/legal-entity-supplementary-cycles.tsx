import { PlusIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { data, Link, redirect, useLocation } from "react-router";

import {
  isAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import {
  listPayGroupsSeenAs,
  seenAs,
} from "../data/legal-entity-access.server";
import { requireLegalEntityView } from "../lib/legal-entity-access.server";
import { OptionalLink } from "../components/optional-link";
import { ShowArchived } from "../components/show-archived";
import { SupplementaryCycleActions } from "../components/supplementary-cycle-actions";
import { entitiesDataContext } from "../data/legal-entities.server";
import { milestoneSetsPath } from "../lib/milestone-set-search";
import { payDateStructureInWords } from "../lib/pay-groups";
import {
  keepListSearch,
  legalEntitiesPath,
  useListSearch,
} from "../lib/search";
import {
  cyclesOfPayGroupAnchor,
  supplementaryCycleAnchor,
  supplementaryCyclesTabOf,
  supplementaryCycleEditOf,
} from "../lib/supplementary-cycles";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-supplementary-cycles";

/**
 * The Legal Entity's Pay groups, Archived ones too, as the Pay groups tab
 * lists them, each with its Supplementary cycles, open ones first, then
 * Archived ones, each by name, and each with its Drafts, and whether
 * cycles can be added, Archived and Restored: only by an Administrator,
 * and not while the Legal Entity is Archived. Whoever sees its Pay groups tab sees this; its
 * Employer of record's Accounts (ADR 0064) go to its Workers tab instead,
 * keeping the search, and a Payroll provider's members see only the Pay
 * groups it runs, with no Milestone set or Drafts (ADR 0110). Its page
 * 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  if (!view.whole && !seenAs(view).payrollProvider) {
    throw redirect(
      `${legalEntitiesPath}/${legalEntity.id}/workers${url.search}`,
    );
  }
  const [payGroups, cycles, drafts, administrator] = await Promise.all([
    listPayGroupsSeenAs(entities, view, legalEntity.id),
    entities.listSupplementaryCycles(params.id),
    view.whole
      ? entities.countCycleDrafts(params.id)
      : ({} as Record<string, number>),
    isAdministrator(context),
  ]);
  return {
    // Cycles are added and edited by an Administrator alone, and not while the Legal
    // Entity is Archived.
    editable: administrator && !legalEntity.archived,
    // Milestone sets are an Administrator's alone, so only they get links.
    administrator,
    payGroups: payGroups.map(({ id, name, archived }) => ({
      id,
      name,
      archived,
      cycles: cycles
        .filter((cycle) => cycle.payGroupId === id)
        .map((cycle) => ({
          id: cycle.id,
          payGroupId: cycle.payGroupId,
          name: cycle.name,
          archived: cycle.archived,
          // What Archiving it would discard.
          drafts: drafts[cycle.id] ?? 0,
          pattern: payDateStructureInWords(cycle),
          // `null` for a Payroll provider's member, who's shown none.
          milestoneSet: view.whole ? cycle.milestoneSet : null,
        })),
    })),
  };
}

/** Why a cycle's Archive or Restore was refused, as its toast says it. */
const refusals = {
  payGroupArchived: "its pay group is archived",
  legalEntityArchived: "its legal entity is archived",
} as const;

/**
 * Archives or Restores the Supplementary cycle `cycleId` of the Legal
 * Entity's Pay group `payGroupId`, as the form's `intent` says, then shows
 * this tab, keeping only the list's search. One whose Pay group or Legal
 * Entity was Archived meanwhile is refused, for the `clientAction` to say
 * why.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const payGroupId = form.get("payGroupId");
  const cycleId = form.get("cycleId");
  if (typeof payGroupId !== "string" || typeof cycleId !== "string") {
    throw data(null, { status: 400 });
  }
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "archive"
      ? await entities.archiveSupplementaryCycle(params.id, payGroupId, cycleId)
      : intent === "restore"
        ? await entities.restoreSupplementaryCycle(
            params.id,
            payGroupId,
            cycleId,
          )
        : undefined;
  if (!written) throw data(null, { status: 400 });
  const tab = `${supplementaryCyclesTabOf(params.id)}${keepListSearch(url.search)}`;
  if (!written.ok) {
    if (written.failure === "notFound") throw data(null, { status: 404 });
    return { refused: refusals[written.failure], tab };
  }
  return redirect(tab);
}

/**
 * Says it Archived or Restored the cycle once it's done, or keeps the tab
 * as it was, with an error toast, if it fails. A refusal says why, and
 * shows the tab as it is now. Each form submits the cycle's `cycleName`
 * for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, "cycleName");
  if (written && "refused" in written) {
    const verb = form.get("intent") === "restore" ? "restore" : "archive";
    return leaveUnsaved(
      `Couldn’t ${verb} ${String(form.get("cycleName"))}: ${written.refused}`,
      written.tab,
    );
  }
  return written;
}

/**
 * The Legal Entity's Supplementary cycles tab, after Pay groups: each Pay
 * group, open ones first, then Archived ones with their badge, its open
 * Supplementary cycles under it, and with Show archived its Archived ones
 * too, with their badge, each with its name, its Pay frequency (with its
 * Period start) and Pay date rule in words, and its Milestone set, linking
 * to the set's page for an Administrator; and, should they be editable,
 * Add supplementary cycle on each open Pay group, and each of its cycles'
 * actions menu. A Show archived switch, on the last Pay group's Add line,
 * is off at first, unless the link that opened the tab goes to an
 * Archived cycle. Each Pay
 * group's and cycle's id is what links to them go to.
 */
export default function LegalEntitySupplementaryCycles({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { editable, administrator, payGroups } = loaderData;
  const search = useListSearch();
  const { hash } = useLocation();
  const [archived, setArchived] = useState(() =>
    payGroups.some(({ cycles }) =>
      cycles.some(
        (cycle) =>
          cycle.archived && hash === `#${supplementaryCycleAnchor(cycle.id)}`,
      ),
    ),
  );
  useLeaveUnsaved();
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Supplementary cycles" className="flex flex-col gap-6">
        {payGroups.map((payGroup, index) => (
          <li
            key={payGroup.id}
            id={cyclesOfPayGroupAnchor(payGroup.id)}
            className="flex flex-col gap-2"
          >
            <div className="flex items-center gap-2 border-b pb-2">
              <h3 className="font-medium">{payGroup.name}</h3>
              {payGroup.archived && <ArchivedBadge />}
            </div>
            {payGroup.cycles.filter((cycle) => archived || !cycle.archived)
              .length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No supplementary cycle yet.
              </p>
            ) : (
              <ul className="flex flex-col divide-y">
                {payGroup.cycles
                  .filter((cycle) => archived || !cycle.archived)
                  .map((cycle) => (
                    <li
                      key={cycle.id}
                      id={supplementaryCycleAnchor(cycle.id)}
                      data-cycle
                      className="flex items-start gap-2 py-2"
                    >
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span data-line className="font-medium">
                          {cycle.name}
                        </span>
                        <span
                          data-line
                          className="text-sm text-muted-foreground"
                        >
                          {cycle.pattern}
                        </span>
                        {cycle.milestoneSet !== null && (
                          <span
                            data-line
                            className="text-sm text-muted-foreground"
                          >
                            Milestone set:{" "}
                            {cycle.milestoneSet ? (
                              <>
                                <OptionalLink
                                  to={`${milestoneSetsPath}/${cycle.milestoneSet.id}`}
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
                        )}
                      </div>
                      <span className="flex shrink-0 items-center gap-1">
                        {cycle.archived && <ArchivedBadge />}
                        {editable && !payGroup.archived && (
                          <SupplementaryCycleActions
                            cycle={cycle}
                            editTo={{
                              pathname: supplementaryCycleEditOf(params.id, {
                                payGroupId: payGroup.id,
                                id: cycle.id,
                              }),
                              search,
                            }}
                            drafts={cycle.drafts}
                          />
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
            {(index === payGroups.length - 1 ||
              (editable && !payGroup.archived)) && (
              <div className="flex items-center gap-3">
                {editable && !payGroup.archived && (
                  <Button variant="outline" size="sm" asChild>
                    <Link
                      to={{
                        pathname: `${legalEntitiesPath}/${params.id}/pay-groups/${payGroup.id}/supplementary-cycles/new`,
                        search,
                      }}
                    >
                      <PlusIcon aria-hidden className="size-4" />
                      Add supplementary cycle
                    </Link>
                  </Button>
                )}
                {index === payGroups.length - 1 && (
                  <ShowArchived
                    checked={archived}
                    onCheckedChange={setArchived}
                  />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
