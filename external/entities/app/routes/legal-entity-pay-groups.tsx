import {
  ArrowUturnLeftIcon,
  InformationCircleIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { data, Form, Link, redirect } from "react-router";

import { ArchivePayGroup } from "../components/archive-pay-group";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  payGroupAnchor,
  payDateStructureInWords,
  type PayGroup,
} from "../lib/pay-groups";
import { legalEntityPageOf, useListSearch } from "../lib/search";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-pay-groups";

/**
 * The Legal Entity's Pay groups, Archived ones too, each with the name of
 * the Payroll provider it names as its own, if it does, and of the
 * Milestone set it names, if it does, or the default it follows, and
 * whether the Legal Entity is Archived, which leaves them as they were.
 * Its page 404s for an unknown id first.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const [legalEntity, payGroups, payrollProviders] = await Promise.all([
    entities.findLegalEntity(params.id),
    entities.listPayGroups(params.id),
    entities.listPayrollProviders(),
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
    legalEntityArchived: legalEntity?.archived ?? false,
    payGroups: payGroups.map((payGroup) => {
      const own =
        payGroup.payrollProviderId === null
          ? undefined
          : payrollProvidersById.get(payGroup.payrollProviderId);
      return {
        ...payGroup,
        ownPayrollProvider:
          payGroup.payrollProviderId === null
            ? null
            : own
              ? own.archived
                ? `${own.name} (archived)`
                : own.name
              : payGroup.payrollProviderId,
        // The default it follows now, if it names none.
        defaultMilestoneSetId: defaultMilestoneSetIds.get(payGroup.id) ?? null,
        ownMilestoneSet:
          payGroup.milestoneSetId === null
            ? null
            : (milestoneSetsById.get(payGroup.milestoneSetId) ?? {
                id: payGroup.milestoneSetId,
                name: payGroup.milestoneSetId,
                archived: false,
              }),
      };
    }),
  };
}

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
        return { refused: "its legal entity was archived", tab };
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

/** A Pay group's Restore button: restoring is quick to undo, so it doesn't ask. */
function RestorePayGroup({ payGroup }: { payGroup: PayGroup }) {
  return (
    <Form method="post">
      <input type="hidden" name="payGroupId" value={payGroup.id} />
      <input type="hidden" name="payGroupName" value={payGroup.name} />
      <Button
        type="submit"
        name="intent"
        value="restore"
        variant="outline"
        size="sm"
      >
        <ArrowUturnLeftIcon aria-hidden className="size-4" />
        Restore
      </Button>
    </Form>
  );
}

/**
 * The Legal Entity's Pay groups tab, its page's first: each Pay group's
 * name, its Pay frequency and rule in words, and "Provider: <name>" for
 * one that names its own Payroll provider, but nothing for one that
 * follows its Legal Entity's (ADR 0050), its Milestone set, "Default" or
 * the name of the one it names, linking to the page of the set it uses,
 * open ones first, then Archived ones with their badge, each with Archive,
 * or Restore once Archived, and Edit, unless the Legal Entity is
 * Archived, with one Add pay group below them. Archive is disabled on the
 * last open one. Each row's id is what the header's links to it go to. A
 * Legal Entity with none, which a server a deploy behind can still add,
 * says so, linking to Add pay group.
 */
export default function LegalEntityPayGroups({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { legalEntityArchived, payGroups } = loaderData;
  const search = useListSearch();
  const base = `/entities/${params.id}/pay-groups`;
  const addTo = { pathname: `${base}/new`, search };
  useLeaveUnsaved();

  if (payGroups.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>
          No pay group yet
          {!legalEntityArchived && (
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
        {payGroups.map((payGroup) => (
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
                {payDateStructureInWords(payGroup)}
              </span>
              {payGroup.ownPayrollProvider !== null && (
                <span
                  data-pay-group-payroll-provider
                  className="text-sm text-muted-foreground"
                >
                  Provider: {payGroup.ownPayrollProvider}
                </span>
              )}
              <span
                data-pay-group-milestone-set
                className="text-sm text-muted-foreground"
              >
                Milestone set:{" "}
                {payGroup.ownMilestoneSet === null ? (
                  payGroup.defaultMilestoneSetId === null ? (
                    "Default"
                  ) : (
                    <Link
                      to={`/milestones/${payGroup.defaultMilestoneSetId}`}
                      className="underline"
                    >
                      Default
                    </Link>
                  )
                ) : (
                  <>
                    <Link
                      to={`/milestones/${payGroup.ownMilestoneSet.id}`}
                      className="underline"
                    >
                      {payGroup.ownMilestoneSet.name}
                    </Link>
                    {payGroup.ownMilestoneSet.archived && " (archived)"}
                  </>
                )}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {payGroup.archived && <ArchivedBadge />}
              {!legalEntityArchived && (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    to={{ pathname: `${base}/${payGroup.id}/edit`, search }}
                    aria-label={`Edit ${payGroup.name}`}
                  >
                    <PencilIcon aria-hidden className="size-4" />
                    Edit
                  </Link>
                </Button>
              )}
              {!legalEntityArchived &&
                (payGroup.archived ? (
                  <RestorePayGroup payGroup={payGroup} />
                ) : (
                  <ArchivePayGroup payGroup={payGroup} last={open === 1} />
                ))}
            </span>
          </li>
        ))}
      </ul>
      {!legalEntityArchived && (
        <Button variant="outline" size="sm" className="self-start" asChild>
          <Link to={addTo}>
            <PlusIcon aria-hidden className="size-4" />
            Add pay group
          </Link>
        </Button>
      )}
    </div>
  );
}
