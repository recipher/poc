import { data, redirect } from "react-router";

import { LegalEntityForm } from "../components/legal-entity-form";
import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  fieldErrors,
  legalEntityEdit,
} from "../data/legal-entity-input.server";
import {
  legalEntityFields,
  registrationNumberTaken,
} from "../lib/legal-entity-checks";
import { keepListSearch, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  invalidIn,
  leaveUnsaved,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-edit";

/** The Legal Entity's page at `id`, keeping only the list's search. */
const pageOf = (url: URL, id: string) =>
  `/entities/${id}${keepListSearch(url.search)}`;

/**
 * The Legal Entity to edit. An Archived one is read-only, so its edit URL
 * shows its page. Not found for an unknown or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const legalEntity = await context
    .get(entitiesDataContext)
    .findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  if (legalEntity.archived) throw redirect(pageOf(url, legalEntity.id));
  return { legalEntity };
}

/**
 * Saves the Legal Entity the form submitted, then goes to its page, keeping
 * the list's search. A form that doesn't validate, or whose registration
 * number the save refuses, comes back with each wrong field's error and
 * what was typed. Whom it belongs to isn't submitted: it never changes.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = legalEntityEdit.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, legalEntityFields));
  }
  const entities = context.get(entitiesDataContext);
  const edited = await entities.editLegalEntity(params.id, parsed.data);
  if (!edited.ok) {
    switch (edited.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "registrationNumberTaken":
        return invalid({
          registrationNumber: registrationNumberTaken(
            edited.holder,
            parsed.data.country,
          ),
        });
      case "archived": {
        // Archived since the form opened: it's read-only now, so the
        // `clientAction` shows it as it is, saying why the edit wasn't saved.
        const legalEntity = await entities.findLegalEntity(params.id);
        return {
          archivedLegalName: legalEntity?.legalName ?? parsed.data.legalName,
          page: pageOf(url, params.id),
        };
      }
    }
  }
  return redirect(pageOf(url, params.id));
}

/**
 * Keeps the form as it was, with an error toast, if the save fails
 * unexpectedly. If the Legal Entity was Archived since the form opened,
 * shows its page, with an error toast; what was typed is lost.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const saved = await toastUnexpectedFailure(
    serverAction,
    await failurePrefixFor(request),
  );
  if (saved && "archivedLegalName" in saved) {
    return leaveUnsaved(
      `Couldn’t save ${saved.archivedLegalName}: it was archived by someone else`,
      saved.page,
    );
  }
  return saved;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.legalEntity.legalName}`
        : "Legal Entities",
    },
  ];
}

/**
 * The Legal Entity's fields, filled in, to change, beside the list: whom it
 * belongs to read-only. Cancel goes back to its page.
 */
export default function LegalEntityEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntity } = loaderData;
  const search = useListSearch();
  useSubmissionToast();

  return (
    <LegalEntityForm
      title={`Edit ${legalEntity.legalName}`}
      legalEntity={legalEntity}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/entities/${legalEntity.id}`, search }}
    />
  );
}

/** An unknown Legal Entity: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
