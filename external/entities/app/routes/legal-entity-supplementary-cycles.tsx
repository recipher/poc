import { PlusIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { leaveUnsaved, useLeaveUnsaved } from "@poc/ui/react-router";
import { data, Link, redirect, useLocation } from "react-router";

import { isAdministrator } from "../lib/fga.server";
import {
  listPayGroupsSeenAs,
  seenAs,
} from "../data/legal-entity-access.server";
import {
  requireLegalEntityManager,
  requireLegalEntityView,
} from "../lib/legal-entity-access.server";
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
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-supplementary-cycles";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  if (!view.whole && !seenAs(view).payrollProvider) {
    throw redirect(`${legalEntitiesPath}/${legalEntity.id}${url.search}`);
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
    editable: seenAs(view).manages && !legalEntity.archived,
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
          drafts: drafts[cycle.id] ?? 0,
          pattern: payDateStructureInWords(cycle),
          milestoneSet: view.whole ? cycle.milestoneSet : null,
        })),
    })),
  };
}

const refusals = {
  payGroupArchived: "its Pay group is Archived",
  legalEntityArchived: "its Legal Entity is Archived",
} as const;

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireLegalEntityManager(context, params.id, { mutation: true });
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
                No Supplementary cycle yet.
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
                                {cycle.milestoneSet.archived && " (Archived)"}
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
                      Add Supplementary cycle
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
