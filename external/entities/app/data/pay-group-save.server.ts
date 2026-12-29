import { data, redirect } from "react-router";

import { readForm } from "../lib/form-values.server";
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
    payGroupId?: string;
    entities: EntitiesData;
  },
  save: (input: PayGroupInput) => Promise<SavePayGroupResult>,
) {
  const { values, invalid } = await readForm(request);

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
