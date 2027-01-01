import { formatDate, isDate } from "@poc/ui/lib/date";
import { toastError } from "@poc/ui/components/sonner";
import { toastSubmission } from "@poc/ui/react-router";
import { data, redirect } from "react-router";

import { requirePayGroupManager } from "../lib/legal-entity-access.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { mostPayGroupNameCharacters } from "../lib/pay-group-checks";
import { milestoneSetRefused } from "../lib/pay-group-milestone-sets";
import {
  cycleNameTaken,
  payDatePastRefusal,
  pickablePayDates,
} from "../lib/off-cycles";
import {
  keepScheduleSearch,
  schedulePayGroupPageOf,
  schedulesPath,
} from "../lib/schedule-search";
import { todayInUtc } from "../lib/schedules/pay-periods";
import { recordToasts } from "../lib/record-toasts";

import type { Route } from "./+types/schedules-off-cycle";

const followsDefault = "";

export async function loader({ params, context }: Route.LoaderArgs) {
  await requirePayGroupManager(context, params.payGroupId);
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity } = found;
  if (payGroup.archived || legalEntity.archived) {
    return { closed: true as const };
  }
  const sets = await entities.listOffCycleMilestoneSetChoices({
    kind: milestoneSetKindOf(legalEntity.accountId),
  });
  const defaultSet = sets.find(({ isDefault }) => isDefault);
  const choices = [
    {
      value: followsDefault,
      label: defaultSet ? `Default (${defaultSet.name})` : "Default",
    },
    ...sets.map(({ id, name }) => ({ value: id, label: name })),
  ];
  const unmade = Object.fromEntries(
    await Promise.all(
      choices.map(
        async ({ value }) =>
          [
            value,
            await entities.unmadeOffCyclePayDates(payGroup.id, value || null),
          ] as const,
      ),
    ),
  );
  return {
    closed: false as const,
    choices,
    pickable: pickablePayDates(todayInUtc()),
    unmade,
  };
}

const refusals = {
  payGroupArchived:
    "This Pay group has been Archived, so its Off-cycles can’t be changed.",
  legalEntityArchived:
    "This Pay group’s Legal Entity has been Archived, so its Off-cycles can’t be changed.",
  offCycleArchived:
    "This Off-cycle has been Archived. Restore it to change it.",
  payDatePast: payDatePastRefusal,
  noMilestoneSet:
    "There’s no default Off-cycle milestone set: edit it to choose one.",
  notFound:
    "This Off-cycle is no longer here. Reload to see the Pay group as it is now.",
};

export type OffCycleFields = "name" | "payDate" | "milestoneSetId";

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requirePayGroupManager(context, params.payGroupId, { mutation: true });
  const form = await request.formData();
  const entities = context.get(entitiesDataContext);
  const intent = String(form.get("intent") ?? "add");
  const offCycleId = String(form.get("offCycleId") ?? "");
  const { payGroupId } = params;
  const refused = (refusal: string) =>
    data({ errors: {}, refusal }, { status: 400 });
  const tab = () => redirect(schedulePayGroupPageOf(url, payGroupId));
  if (intent === "generate") {
    const generated = await entities.generateOffCycleAgain(
      payGroupId,
      offCycleId,
    );
    if (!generated.ok) return refused(refusals[generated.failure]);
    return redirect(
      `${schedulesPath}/${payGroupId}/generations/${generated.value.id}${keepScheduleSearch(url.search)}`,
    );
  }
  if (intent === "archive" || intent === "restore") {
    const done =
      intent === "archive"
        ? await entities.archiveOffCycle(payGroupId, offCycleId)
        : await entities.restoreOffCycle(payGroupId, offCycleId);
    if (!done.ok) return refused(refusals[done.failure]);
    return tab();
  }

  const name = String(form.get("name") ?? "").trim();
  const payDate = String(form.get("payDate") ?? "");
  const milestoneSetId = String(form.get("milestoneSetId") ?? "");
  const invalid = (errors: Partial<Record<OffCycleFields, string>>) =>
    data({ errors, refusal: undefined }, { status: 400 });
  const errors: Partial<Record<OffCycleFields, string>> = {};
  if (!name) errors.name = "Enter a name";
  else if (name.length > mostPayGroupNameCharacters) {
    errors.name = `Keep the name to ${mostPayGroupNameCharacters} characters or fewer`;
  }
  if (!isDate(payDate)) errors.payDate = "Choose a Pay date";
  if (Object.keys(errors).length > 0) return invalid(errors);

  const input = { name, payDate, milestoneSetId: milestoneSetId || null };
  const saved =
    intent === "edit"
      ? await entities.editOffCycle(payGroupId, offCycleId, input)
      : await entities.addOffCycle(payGroupId, input);
  if (!saved.ok) {
    switch (saved.failure) {
      case "notFound":
        if (intent === "edit") return refused(refusals.notFound);
        throw data(null, { status: 404 });
      case "payGroupArchived":
      case "legalEntityArchived":
      case "offCycleArchived":
        return refused(refusals[saved.failure]);
      case "payDateOutOfRange": {
        const { from, to } = pickablePayDates(todayInUtc());
        return invalid({
          payDate: `Choose a Pay date from ${formatDate(from)} to ${formatDate(to)}`,
        });
      }
      case "noMilestoneSet":
        return invalid({
          milestoneSetId:
            "There’s no default Off-cycle milestone set: choose one",
        });
      case "nameTaken": {
        const found = await entities.findSchedulePayGroup(payGroupId);
        return invalid({
          name: cycleNameTaken(
            found?.payGroup.name ?? "Its Pay group",
            saved.holder,
          ),
        });
      }
      default:
        return invalid(milestoneSetRefused(saved.failure));
    }
  }
  if (!("generation" in saved.value)) return tab();
  return redirect(
    `${schedulesPath}/${payGroupId}/generations/${saved.value.generation.id}${keepScheduleSearch(url.search)}`,
  );
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const intent = (await request.clone().formData()).get("intent");
  const inPanel = intent === "generate" || intent === "restore";
  const done = await toastSubmission(serverAction, request, (form) => ({
    ...recordToasts(form),
    // The rest are asked for in a dialog, which stays open to say what went wrong.
    failedIn: inPanel ? "toast" : "dialog",
  }));
  if (
    inPanel &&
    done &&
    typeof done === "object" &&
    "refusal" in done &&
    done.refusal
  ) {
    toastError(done.refusal);
  }
  return done;
}
