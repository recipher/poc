import { formatDate, isDate } from "@poc/ui/lib/date";
import { toastError } from "@poc/ui/components/sonner";
import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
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
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/schedules-off-cycle";

/** The Milestone set field's value for Default, which names no set. */
const followsDefault = "";

/**
 * What the Add off-cycle dialog offers, for the Pay group: the Off-cycle
 * milestone sets of its Legal Entity's kind, Default first, naming the
 * pool's default should there be one, the Pay dates it may pick (from
 * today, UTC, to the end of next year), and, by each choice's value, the
 * runs of those Pay dates it couldn't be generated for today, with why: the
 * pre-check. An Archived Pay group, or one of an Archived Legal Entity,
 * offers nothing (`closed`); not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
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

/** Why the form's Off-cycle can't be added or saved, beside no one field. */
const refusals = {
  payGroupArchived:
    "This pay group has been archived, so its off-cycles can’t be changed.",
  legalEntityArchived:
    "This pay group’s legal entity has been archived, so its off-cycles can’t be changed.",
  offCycleArchived:
    "This off-cycle has been archived. Restore it to change it.",
  payDatePast: payDatePastRefusal,
  noMilestoneSet:
    "There’s no default off-cycle milestone set: edit it to choose one.",
  notFound:
    "This off-cycle is no longer here. Reload to see the pay group as it is now.",
};

/** The form's fields, and what was typed, should it come back. */
export type OffCycleFields = "name" | "payDate" | "milestoneSetId";

/**
 * Adds (`intent=add`) the Off-cycle the form submitted (its `name`,
 * `payDate` and `milestoneSetId`, blank for Default) to the Pay group and
 * generates its Draft, then goes to that Generation's result, in the
 * Generations tab, keeping the list's search, which says why should it
 * have made no Draft; or saves the Off-cycle `offCycleId` as edited
 * (`intent=edit`), generating nothing, and shows the Schedules tab again.
 * A form that doesn't validate, whose name another of the Pay group's
 * Supplementary cycles or Off-cycles has, whose Pay date isn't pickable
 * today, or whose Milestone set is refused, comes back with each wrong
 * field's error; one whose Pay group, Legal Entity or Off-cycle was
 * Archived since it opened, with why.
 *
 * Generates the Off-cycle `offCycleId` again (`intent=generate`), then
 * goes to the Generation's result, or Archives (`intent=archive`) or
 * Restores (`intent=restore`) it, then shows the Schedules tab again;
 * each refusal comes back as `refusal`, which the clientAction toasts.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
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
  if (!isDate(payDate)) errors.payDate = "Pick a pay date";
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
          payDate: `Pick a pay date from ${formatDate(from)} to ${formatDate(to)}`,
        });
      }
      case "noMilestoneSet":
        return invalid({
          milestoneSetId:
            "There’s no default off-cycle milestone set: choose one",
        });
      case "nameTaken": {
        const found = await entities.findSchedulePayGroup(payGroupId);
        return invalid({
          name: cycleNameTaken(
            found?.payGroup.name ?? "Its pay group",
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

/**
 * Says it added, saved, generated, Archived or Restored the Off-cycle
 * once it has, by its name, or keeps the dialog as it was, with an error
 * toast, should it fail unexpectedly. A refusal to generate, Archive or
 * Restore, which has no form to show it, is an error toast too.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const intent = (await request.clone().formData()).get("intent");
  const done = await toastSubmission(serverAction, request, "name");
  if (
    (intent === "generate" || intent === "archive" || intent === "restore") &&
    done &&
    typeof done === "object" &&
    "refusal" in done &&
    done.refusal
  ) {
    toastError(done.refusal);
  }
  return done;
}
