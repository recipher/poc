import { data, redirect } from "react-router";

import { payGroupFields, payGroupNameTaken } from "../lib/pay-group-checks";
import { keepListSearch } from "../lib/search";
import type { EntitiesData, SavePayGroupResult } from "./legal-entities.server";
import { fieldErrors } from "./legal-entity-input.server";
import { payGroupInput, type PayGroupInput } from "./pay-group-input.server";

/** The Legal Entity's page, on its Pay groups tab, keeping the list's search. */
export const payGroupsTabOf = (url: URL, legalEntityId: string) =>
  `/entities/${legalEntityId}${keepListSearch(url.search)}`;

/**
 * What the Pay group form's server actions do: parse what the form
 * submitted with `payGroupInput`, save it with `save`, then go to the Legal
 * Entity's Pay groups tab, keeping the list's search. A form that doesn't
 * validate, or whose name another of the Legal Entity's Pay groups has,
 * comes back with each wrong field's error and what was typed. If the
 * Legal Entity was Archived since the form opened, it says so, for the
 * `clientAction` to leave for its page; an unknown one, or Pay group, is
 * not found.
 */
export async function savePayGroup(
  {
    request,
    url,
    legalEntityId,
    entities,
  }: {
    request: Request;
    url: URL;
    legalEntityId: string;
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
  const tab = payGroupsTabOf(url, legalEntityId);
  if (!saved.ok) {
    switch (saved.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "nameTaken": {
        const legalEntity = await entities.findLegalEntity(legalEntityId);
        return invalid({
          payGroupName: payGroupNameTaken(
            legalEntity?.legalName ?? "Its legal entity",
            saved.holder,
          ),
        });
      }
      case "archived": {
        const legalEntity = await entities.findLegalEntity(legalEntityId);
        return { archivedLegalName: legalEntity?.legalName ?? "", page: tab };
      }
    }
  }
  return redirect(tab);
}
