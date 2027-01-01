import { invalidIn, toastSubmission } from "@poc/ui/react-router";
import { redirect } from "react-router";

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
import { readForm } from "../lib/form-values.server";
import { milestoneSetNameTaken } from "../lib/milestone-set-checks";
import { poolOf } from "../lib/milestone-sets";
import {
  milestoneSetListSearchOf,
  milestoneSetPageOf,
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import { recordToasts } from "../lib/record-toasts";

import type { Route } from "./+types/milestone-set-new";

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { frequency, kind } = milestoneSetListSearchOf(url.search);
  return { frequency, kind };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);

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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, recordToasts);
}

export function meta() {
  return [{ title: "Add a Milestone set" }];
}

export default function MilestoneSetNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useMilestoneSetSearch();

  return (
    <MilestoneSetForm
      title="Add a Milestone set"
      initial={loaderData}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: milestoneSetsPath, search }}
    />
  );
}
