import { InformationCircleIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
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

/**
 * The Legal Entity's Pay groups, Archived ones too, each with the name of
 * the Payroll provider it names as its own, if it does, and of the
 * Milestone set it names, if it does, or the default it follows, how many
 * open Supplementary cycles it has, and whether they can be changed: only by an Administrator, and not while the
 * Legal Entity is Archived, which leaves them as they were.
 * Its page 404s for an unknown id first. Its Employer of record's Accounts
 * (ADR 0064) go to its Workers tab instead, keeping the search. A Payroll
 * provider's members see only the Pay groups it runs, with no Payroll
 * provider, Milestone set or Drafts (ADR 0110).
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  if (!view.whole) {
    // Its Pay groups aren't its Employer of record's Accounts' to see, so
    // they open at its Workers.
    if (!seenAs(view).payrollProvider) {
      throw redirect(
        `${legalEntitiesPath}/${legalEntity.id}/workers${url.search}`,
      );
    }
    const [payGroups, cycles] = await Promise.all([
      listPayGroupsSeenAs(entities, view, legalEntity.id),
      entities.listSupplementaryCycles(legalEntity.id),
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
  // The default each of the others follows now, read as every Pay group's
  // effective set is.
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
    // Its Pay groups can be changed: by an Administrator alone, and not
    // while the Legal Entity is Archived.
    editable: administrator && !legalEntity.archived,
    // Milestone sets are an Administrator's alone, so only they get links.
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
        // What Archiving it would discard, across how many Cycles.
        drafts: drafts[payGroup.id] ?? { drafts: 0, cycles: 0 },
        milestoneSet: {
          // The default it follows now, if it names none.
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

/**
 * What everyone who sees a Pay group is shown of it: its name, how it's
 * paid, in words, and how many of `cycles`, its Legal Entity's
 * Supplementary cycles, are its own and open, which their own tab lists.
 */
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

/**
 * Archives or restores the Legal Entity's Pay group `payGroupId`, as the
 * form's `intent` says, then shows this tab, keeping only the list's
 * search. An Archive of the Legal Entity's last open Pay group, or of one
 * whose Legal Entity was Archived meanwhile, is refused, for the
 * `clientAction` to say why.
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

/**
 * Says it Archived or restored the Pay group once it's done, or keeps the
 * tab as it was, with an error toast, if it fails. A refusal says why, and
 * shows the tab as it is now. Each form submits the Pay group's `payGroupName` for
 * the toast.
 */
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

/**
 * The Legal Entity's Pay groups tab, its page's first: each Pay group's
 * name, its Pay frequency and rule in words, and "Provider: <name>" for
 * one that names its own Payroll provider, but nothing for one that
 * follows its Legal Entity's (ADR 0050), its Milestone set, "Default" or
 * the name of the one it names, linking to the page of the set it uses
 * (nothing for a Payroll provider's member, ADR 0110),
 * and "n supplementary cycles", should it have any, linking to it on the
 * Supplementary cycles tab, open ones first, then, with Show archived,
 * Archived ones with their badge, each with an actions menu, Edit, then
 * Archive, or Restore once Archived, with one Add pay group below them,
 * unless they can't be changed, and the Show archived switch on its
 * line, off at first, unless the link that opened the tab goes to an Archived one.
 * Archive is disabled on the last open one. Each row's id is what links
 * to it go to. A Legal Entity with none, which a server a deploy behind
 * can still add, says so, linking to Add pay group if they can be.
 */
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
