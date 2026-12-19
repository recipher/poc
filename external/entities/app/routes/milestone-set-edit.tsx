import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { MilestoneSetForm } from "../components/milestone-set-form";
import { MilestoneSetNotFound } from "../components/milestone-set-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetErrors,
  milestoneSetInput,
} from "../data/milestone-set-input.server";
import { milestoneSetNameTaken } from "../lib/milestone-set-checks";
import {
  milestoneSetPageOf,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import { poolOf } from "../lib/milestone-sets";
import {
  invalidIn,
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/milestone-set-edit";

/**
 * The Milestone set to edit, with its latest version. An Archived one is
 * read-only, so its edit URL shows its page. Not found for an unknown or
 * malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const milestoneSet = await context
    .get(entitiesDataContext)
    .findMilestoneSet(params.id);
  if (!milestoneSet) throw data(null, { status: 404 });
  if (milestoneSet.archived) {
    throw redirect(milestoneSetPageOf(url, milestoneSet.id));
  }
  return { milestoneSet };
}

/**
 * Saves the Milestone set's name and Milestones as the form submitted
 * them, a new version if the Milestones changed, then goes to its page,
 * keeping the list's search. Its Pay frequency and kind never change, so
 * they're checked as its own, whatever's sent. A form that doesn't
 * validate, or whose name another set has, comes back with each wrong
 * field's error and what was typed.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const entities = context.get(entitiesDataContext);
  const milestoneSet = await entities.findMilestoneSet(params.id);
  if (!milestoneSet) throw data(null, { status: 404 });
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  values.frequency = poolOf(milestoneSet.frequency);
  values.kind = milestoneSet.kind;
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = milestoneSetInput.safeParse(values);
  if (!parsed.success) {
    return invalid(milestoneSetErrors(parsed.error, values));
  }
  const saved = await entities.saveMilestoneSet(milestoneSet.id, parsed.data);
  if (!saved.ok) {
    switch (saved.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "nameTaken":
        return invalid({
          milestoneSetName: milestoneSetNameTaken(
            saved.holder,
            poolOf(milestoneSet.frequency),
            milestoneSet.kind,
          ),
        });
      case "archived":
        // Archived since the form opened: it's read-only now, so the
        // `clientAction` shows it as it is, saying why the edit wasn't saved.
        return {
          archivedName: milestoneSet.name,
          page: milestoneSetPageOf(url, milestoneSet.id),
        } satisfies ArchivedMeanwhile;
    }
  }
  return redirect(milestoneSetPageOf(url, milestoneSet.id));
}

/**
 * Says it saved the Milestone set once it's saved, or keeps the form as it
 * was, with an error toast, if the save fails unexpectedly
 * (`toastSaveUnlessArchived`).
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSaveUnlessArchived(serverAction, request, "milestoneSetName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.milestoneSet.name}`
        : "Milestone Sets",
    },
  ];
}

/**
 * The Milestone set's name and Milestones, filled in, to change, beside
 * the list. Cancel goes back to its page.
 */
export default function MilestoneSetEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { milestoneSet } = loaderData;
  const search = useMilestoneSetSearch();
  useLeaveUnsaved();

  return (
    <MilestoneSetForm
      title={`Edit ${milestoneSet.name}`}
      milestoneSet={milestoneSet}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/milestones/${milestoneSet.id}`, search }}
    />
  );
}

/** An unknown Milestone set: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <MilestoneSetNotFound error={error} />;
}
