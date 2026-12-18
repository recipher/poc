import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { MilestoneSetForm } from "../components/milestone-set-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetErrors,
  milestoneSetInput,
} from "../data/milestone-set-input.server";
import { milestoneSetNameTaken } from "../lib/milestone-set-checks";
import { poolOf } from "../lib/milestone-sets";
import {
  milestoneSetListSearchOf,
  milestoneSetPageOf,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import { invalidIn, toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/milestone-set-new";

/**
 * The pool (a Pay frequency, or Off-cycle) and kind to start with: the
 * list's filters', if set.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { frequency, kind } = milestoneSetListSearchOf(url.search);
  return { frequency, kind };
}

/**
 * Adds the Milestone set the form submitted, with version 1 of its
 * Milestones, then goes to its page, keeping the list's search. A form
 * that doesn't validate, or whose name its Pay frequency and kind already
 * have, comes back with each wrong field's error and what was typed.
 */
export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = milestoneSetInput.safeParse(values);
  if (!parsed.success) {
    return invalid(milestoneSetErrors(parsed.error, values));
  }
  const added = await context
    .get(entitiesDataContext)
    .addMilestoneSet(parsed.data);
  if (!added.ok) {
    return invalid({
      milestoneSetName: milestoneSetNameTaken(
        added.holder,
        poolOf(parsed.data.frequency),
        parsed.data.kind,
      ),
    });
  }
  return redirect(milestoneSetPageOf(url, added.value.id));
}

/**
 * Says it added the Milestone set once it's saved, or keeps the form as it
 * was, with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "milestoneSetName");
}

export function meta() {
  return [{ title: "Add a milestone set" }];
}

/**
 * A new Milestone set, the Pay date alone, beside the list, of the list's
 * Pay frequency and kind, if it's filtered to them. Cancel goes back to the
 * list.
 */
export default function MilestoneSetNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useMilestoneSetSearch();

  return (
    <MilestoneSetForm
      title="Add a milestone set"
      initial={loaderData}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/milestones", search }}
    />
  );
}
