import { data, redirect } from "react-router";

import { cycleNameTaken } from "../lib/off-cycles";
import { milestoneSetRefused } from "../lib/pay-group-milestone-sets";
import { keepListSearch } from "../lib/search";
import type { ArchivedMeanwhile } from "../lib/submission-toast";
import {
  supplementaryCycleFields,
  supplementaryCycleFixedHint,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";
import type { EntitiesData } from "./legal-entities.server";
import { fieldErrors } from "./legal-entity-input.server";
import { payGroupInput } from "./pay-group-input.server";
import type {
  EditSupplementaryCycleResult,
  SupplementaryCycleInput,
} from "./supplementary-cycles.server";

/** The Legal Entity's Supplementary cycles tab, keeping the list's search. */
export const supplementaryCyclesTabIn = (url: URL, legalEntityId: string) =>
  `${supplementaryCyclesTabOf(legalEntityId)}${keepListSearch(url.search)}`;

/**
 * What the Supplementary cycle form's server actions do: parse what the
 * form submitted with `payGroupInput`, save it with `save`, then go to the
 * Legal Entity's Supplementary cycles tab, keeping the list's search. A
 * form that doesn't validate, whose name another of the Pay group's cycles
 * has, whose Milestone set is refused, or whose new Pay frequency or
 * Period start the cycle's own Live Schedules fix (saying "now" if the
 * form didn't show them fixed: an approval overtook it), comes back with
 * each wrong field's error and what was typed. If the cycle, its Pay group
 * or its Legal Entity was Archived since the form opened, it says so, for
 * the `clientAction` to leave for the tab; an unknown one is not found.
 */
export async function saveSupplementaryCycle(
  {
    request,
    url,
    legalEntityId,
    payGroupId,
    cycleId,
    entities,
  }: {
    request: Request;
    url: URL;
    legalEntityId: string;
    payGroupId: string;
    /** The cycle edited; none to add one. */
    cycleId?: string;
    entities: EntitiesData;
  },
  save: (
    input: SupplementaryCycleInput,
  ) => Promise<EditSupplementaryCycleResult>,
) {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = payGroupInput.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, supplementaryCycleFields));
  }
  const { name, frequency, periodStart, rule, milestoneSetId } = parsed.data;
  const saved = await save({
    name,
    frequency,
    periodStart,
    rule,
    milestoneSetId,
  });
  const tab = supplementaryCyclesTabIn(url, legalEntityId);
  if (!saved.ok) {
    switch (saved.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "milestoneSetUnavailable":
      case "milestoneSetOtherFrequency":
      case "milestoneSetOtherKind":
      case "milestoneSetArchived":
        return invalid(milestoneSetRefused(saved.failure));
      case "nameTaken": {
        const payGroup = await entities.findPayGroup(legalEntityId, payGroupId);
        return invalid({
          payGroupName: cycleNameTaken(
            payGroup?.name ?? "Its pay group",
            saved.holder,
          ),
        });
      }
      case "structureFixed": {
        // A form shown fixed sends `structure`; one that wasn't lost the
        // race to an approval.
        const error = `${supplementaryCycleFixedHint}${values.structure === "fixed" ? "" : " now"}`;
        const current = cycleId
          ? await entities.findSupplementaryCycle(
              legalEntityId,
              payGroupId,
              cycleId,
            )
          : undefined;
        return invalid(
          current && current.frequency === frequency
            ? { periodStart: error }
            : { frequency: error },
        );
      }
      case "supplementaryCycleArchived":
      case "payGroupArchived":
      case "legalEntityArchived": {
        const [legalEntity, payGroup, cycle] = await Promise.all([
          entities.findLegalEntity(legalEntityId),
          entities.findPayGroup(legalEntityId, payGroupId),
          cycleId
            ? entities.findSupplementaryCycle(
                legalEntityId,
                payGroupId,
                cycleId,
              )
            : undefined,
        ]);
        const archivedName = {
          supplementaryCycleArchived: cycle?.name,
          payGroupArchived: payGroup?.name,
          legalEntityArchived: legalEntity?.legalName,
        }[saved.failure];
        return {
          archivedName: archivedName ?? "",
          page: tab,
        } satisfies ArchivedMeanwhile;
      }
    }
  }
  return redirect(tab);
}
