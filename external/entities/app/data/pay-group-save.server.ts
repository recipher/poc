import { data, redirect } from "react-router";

import { payGroupFields, payGroupNameTaken } from "../lib/pay-group-checks";
import { milestoneSetRefused } from "../lib/pay-group-milestone-sets";
import { payrollProviderRefused } from "../lib/payroll-provider-refusals";
import { fixedHint } from "../lib/pay-groups";
import { legalEntityPageOf } from "../lib/search";
import type { ArchivedMeanwhile } from "../lib/submission-toast";
import type {
  EntitiesData,
  LegalEntity,
  SavePayGroupResult,
} from "./legal-entities.server";
import { fieldErrors } from "./legal-entity-input.server";
import { payGroupInput, type PayGroupInput } from "./pay-group-input.server";

/**
 * `legalEntity`, as found, to add or edit a Pay group of, for the Pay group
 * form's loaders: not found if there's none, and, as an Archived one is
 * read-only, its page instead, keeping the list's search.
 */
export function openLegalEntity(
  url: URL,
  legalEntity: LegalEntity | undefined,
) {
  if (!legalEntity) throw data(null, { status: 404 });
  if (legalEntity.archived) {
    throw redirect(legalEntityPageOf(url, legalEntity.id));
  }
  return legalEntity;
}

/**
 * What the Pay group form's server actions do: parse what the form
 * submitted with `payGroupInput`, save it with `save`, then go to the Legal
 * Entity's Pay groups tab, keeping the list's search. A form that doesn't
 * validate, whose name another of the Legal Entity's Pay groups has,
 * whose newly named Payroll provider is Archived or gone, or whose newly
 * named Milestone set is refused, or whose new Pay frequency or Period
 * start Live Schedules fix (saying "now" if the form didn't show them
 * fixed: an approval overtook it), comes back with each wrong field's error
 * and what was typed. If the
 * Legal Entity was Archived since the form opened, it says so, for the
 * `clientAction` to leave for its page; an unknown one, or Pay group, is
 * not found.
 */
export async function savePayGroup(
  {
    request,
    url,
    legalEntityId,
    payGroupId,
    entities,
  }: {
    request: Request;
    url: URL;
    legalEntityId: string;
    /** The Pay group edited; none to add one. */
    payGroupId?: string;
    entities: EntitiesData;
  },
  save: (input: PayGroupInput) => Promise<SavePayGroupResult>,
) {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = payGroupInput.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, payGroupFields));
  }
  const saved = await save(parsed.data);
  const tab = legalEntityPageOf(url, legalEntityId);
  if (!saved.ok) {
    switch (saved.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "payrollProviderArchived":
      case "payrollProviderUnavailable":
        return invalid(
          payrollProviderRefused("payGroupPayrollProviderId", saved.failure),
        );
      case "milestoneSetUnavailable":
      case "milestoneSetOtherFrequency":
      case "milestoneSetOtherKind":
      case "milestoneSetArchived":
        return invalid(milestoneSetRefused(saved.failure));
      case "nameTaken": {
        const legalEntity = await entities.findLegalEntity(legalEntityId);
        return invalid({
          payGroupName: payGroupNameTaken(
            legalEntity?.legalName ?? "Its legal entity",
            saved.holder,
          ),
        });
      }
      case "structureFixed": {
        // A form shown fixed sends `structure`; one that wasn't lost the
        // race to an approval.
        const error = `${fixedHint}${values.structure === "fixed" ? "" : " now"}`;
        const current = payGroupId
          ? await entities.findPayGroup(legalEntityId, payGroupId)
          : undefined;
        return invalid(
          current && current.frequency === parsed.data.frequency
            ? { periodStart: error }
            : { frequency: error },
        );
      }
      case "archived": {
        const legalEntity = await entities.findLegalEntity(legalEntityId);
        return {
          archivedName: legalEntity?.legalName ?? "",
          page: tab,
        } satisfies ArchivedMeanwhile;
      }
    }
  }
  return redirect(tab);
}
