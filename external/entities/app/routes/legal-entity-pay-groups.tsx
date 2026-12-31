import { InformationCircleIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { data, Link, redirect, useLocation } from "react-router";

import { isAdministrator } from "../lib/fga.server";
import {
  listPayGroupsSeenAs,
  seenAs,
  workersNamePayGroups,
} from "../data/legal-entity-access.server";
import {
  paidWorkersSeen,
  requireLegalEntityManager,
  requireLegalEntityView,
} from "../lib/legal-entity-access.server";
import { OptionalLink } from "../components/optional-link";
import { PayGroupActions } from "../components/pay-group-actions";
import { ShowArchived } from "../components/show-archived";
import { entitiesDataContext } from "../data/legal-entities.server";
import { milestoneSetsPath } from "../lib/milestone-set-search";
import {
  payGroupAnchor,
  payDateStructureInWords,
  type PayGroup,
} from "../lib/pay-groups";
import {
  legalEntitiesPath,
  legalEntityPageOf,
  useListSearch,
} from "../lib/search";
import {
  cyclesOfPayGroupAnchor,
  supplementaryCyclesInWords,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-pay-groups";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  if (!view.whole) {
    const { payrollProvider } = seenAs(view);
    // An Employer of record opens at its Workers, where they say it all.
    if (
      workersNamePayGroups(view, await paidWorkersSeen(context, view, null))
    ) {
      throw redirect(
        `${legalEntitiesPath}/${legalEntity.id}/workers${url.search}`,
      );
    }
    const [payGroups, cycles] = await Promise.all([
      listPayGroupsSeenAs(entities, view, legalEntity.id),
      payrollProvider ? entities.listSupplementaryCycles(legalEntity.id) : [],
    ]);
    return {
      editable: false,
      administrator: false,
      payGroups: payGroups.map((payGroup) => ({
        ...shown(payGroup, cycles),
        ownPayrollProvider: null,
        drafts: { drafts: 0, cycles: 0 },
        milestoneSet: undefined,
      })),
    };
  }
  const [payGroups, payrollProviders, drafts, cycles, administrator] =
    await Promise.all([
      entities.listPayGroups(params.id),
      entities.listPayrollProviders(),
      entities.countDrafts(params.id),
      entities.listSupplementaryCycles(params.id),
      isAdministrator(context),
    ]);
  const named = payGroups.map(({ milestoneSetId }) => milestoneSetId);
  const milestoneSetsById = new Map(
    (named.some((id) => id !== null)
      ? await entities.listMilestoneSetChoices({ keep: named })
      : []
    ).map((milestoneSet) => [milestoneSet.id, milestoneSet]),
  );
  const defaultMilestoneSetIds = new Map(
    await Promise.all(
      payGroups
        .filter(({ milestoneSetId }) => milestoneSetId === null)
        .map(
          async ({ id }) =>
            [
              id,
              (await entities.findEffectiveMilestoneSet(params.id, id))?.id ??
                null,
            ] as const,
        ),
    ),
  );
  const payrollProvidersById = new Map(
    payrollProviders.map((payrollProvider) => [
      payrollProvider.id,
      payrollProvider,
    ]),
  );
  return {
    editable: view.manages && !legalEntity.archived,
    administrator,
    payGroups: payGroups.map((payGroup) => {
      const own =
        payGroup.payrollProviderId === null
          ? undefined
          : payrollProvidersById.get(payGroup.payrollProviderId);
      return {
        ...shown(payGroup, cycles),
        ownPayrollProvider:
          payGroup.payrollProviderId === null
            ? null
            : own
              ? own.archived
                ? `${own.name} (archived)`
                : own.name
              : payGroup.payrollProviderId,
        drafts: drafts[payGroup.id] ?? { drafts: 0, cycles: 0 },
        milestoneSet: {
          defaultId: defaultMilestoneSetIds.get(payGroup.id) ?? null,
          own:
            payGroup.milestoneSetId === null
              ? null
              : (milestoneSetsById.get(payGroup.milestoneSetId) ?? {
                  id: payGroup.milestoneSetId,
                  name: payGroup.milestoneSetId,
                  archived: false,
                }),
        },
      };
    }),
  };
}

const shown = (
  payGroup: PayGroup,
  cycles: readonly { payGroupId: string; archived: boolean }[],
) => ({
  id: payGroup.id,
  name: payGroup.name,
  archived: payGroup.archived,
  payDates: payDateStructureInWords(payGroup),
  supplementaryCycles: cycles.filter(
    (cycle) => cycle.payGroupId === payGroup.id && !cycle.archived,
  ).length,
});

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
  if (typeof payGroupId !== "string") throw data(null, { status: 400 });
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "archive"
      ? await entities.archivePayGroup(params.id, payGroupId)
      : intent === "restore"
        ? await entities.restorePayGroup(params.id, payGroupId)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  const tab = legalEntityPageOf(url, params.id);
  if (!written.ok) {
    switch (written.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "lastOpenPayGroup":
        return { refused: "a legal entity needs at least one pay group", tab };
      case "archived":
        return { refused: "its Legal Entity was archived", tab };
    }
  }
  return redirect(tab);
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, "payGroupName");
  if (written && "refused" in written) {
    const verb = form.get("intent") === "restore" ? "restore" : "archive";
    return leaveUnsaved(
      `Couldn’t ${verb} ${String(form.get("payGroupName"))}: ${written.refused}`,
      written.tab,
    );
  }
  return written;
}

export default function LegalEntityPayGroups({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { editable, administrator, payGroups } = loaderData;
  const search = useListSearch();
  const base = `${legalEntitiesPath}/${params.id}/pay-groups`;
  const addTo = { pathname: `${base}/new`, search };
  const { hash } = useLocation();
  const [archived, setArchived] = useState(() =>
    payGroups.some(
      (payGroup) =>
        payGroup.archived && hash === `#${payGroupAnchor(payGroup.id)}`,
    ),
  );
  useLeaveUnsaved();

  if (payGroups.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>
          No pay group yet
          {editable && (
            <>
              :{" "}
              <Link to={addTo} className="underline">
                add one
              </Link>
            </>
          )}
        </AlertTitle>
      </Alert>
    );
  }

  const open = payGroups.filter((payGroup) => !payGroup.archived).length;
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Pay groups" className="flex flex-col divide-y">
        {payGroups
          .filter((payGroup) => archived || !payGroup.archived)
          .map((payGroup) => (
            <li
              key={payGroup.id}
              id={payGroupAnchor(payGroup.id)}
              className="flex items-center justify-between gap-3 py-3"
            >
              <span className="flex min-w-0 flex-col">
                <span data-pay-group-name className="font-medium">
                  {payGroup.name}
                </span>
                <span
                  data-pay-date-structure
                  className="text-sm text-muted-foreground"
                >
                  {payGroup.payDates}
                </span>
                {payGroup.ownPayrollProvider !== null && (
                  <span
                    data-pay-group-payroll-provider
                    className="text-sm text-muted-foreground"
                  >
                    Provider: {payGroup.ownPayrollProvider}
                  </span>
                )}
                {payGroup.milestoneSet && (
                  <span
                    data-pay-group-milestone-set
                    className="text-sm text-muted-foreground"
                  >
                    Milestone set:{" "}
                    {payGroup.milestoneSet.own === null ? (
                      <OptionalLink
                        to={`${milestoneSetsPath}/${payGroup.milestoneSet.defaultId}`}
                        linked={
                          payGroup.milestoneSet.defaultId !== null &&
                          administrator
                        }
                      >
                        Default
                      </OptionalLink>
                    ) : (
                      <>
                        <OptionalLink
                          to={`${milestoneSetsPath}/${payGroup.milestoneSet.own.id}`}
                          linked={administrator}
                        >
                          {payGroup.milestoneSet.own.name}
                        </OptionalLink>
                        {payGroup.milestoneSet.own.archived && " (archived)"}
                      </>
                    )}
                  </span>
                )}
                {payGroup.supplementaryCycles > 0 && (
                  <Link
                    data-pay-group-supplementary-cycles
                    to={{
                      pathname: supplementaryCyclesTabOf(params.id),
                      search,
                      hash: cyclesOfPayGroupAnchor(payGroup.id),
                    }}
                    className="self-start text-sm text-muted-foreground underline"
                  >
                    {supplementaryCyclesInWords(payGroup.supplementaryCycles)}
                  </Link>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {payGroup.archived && <ArchivedBadge />}
                {editable && (
                  <PayGroupActions
                    payGroup={payGroup}
                    editTo={{ pathname: `${base}/${payGroup.id}/edit`, search }}
                    last={open === 1}
                    drafts={payGroup.drafts.drafts}
                    cycles={payGroup.drafts.cycles}
                  />
                )}
              </span>
            </li>
          ))}
      </ul>
      <div className="flex items-center gap-3">
        {editable && (
          <Button variant="outline" size="sm" asChild>
            <Link to={addTo}>
              <PlusIcon aria-hidden className="size-4" />
              Add pay group
            </Link>
          </Button>
        )}
        <ShowArchived checked={archived} onCheckedChange={setArchived} />
      </div>
    </div>
  );
}
