import {
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { countryName } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";
import { data, redirect } from "react-router";

import { OverseasBasisForm } from "../components/overseas-basis-form";
import { RemoveOverseasBasis } from "../components/remove-overseas-basis";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { overseasBasisInput } from "../data/overseas-basis-input.server";
import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import {
  isInForce,
  needsOverseasBasis,
  overseasBasisFields,
  overseasBasisKindNames,
  overseasBasisMessages,
  type OverseasBasis,
} from "../lib/overseas-basis";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";
import { todayInUk } from "../lib/uk-days";

import type { Route } from "./+types/payroll-provider-overseas-basis";

/** The Payroll provider and its Overseas basis: Not found for an unknown id. */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [payrollProvider, overseasBasis] = await Promise.all([
    entities.findPayrollProvider(params.id),
    entities.findOverseasBasis(params.id),
  ]);
  if (!payrollProvider) throw data(null, { status: 404 });
  return { payrollProvider, overseasBasis, today: todayInUk() };
}

/**
 * Records the Overseas basis the form submitted, or removes the one there
 * is, as `intent` says, then shows the tab again, keeping the list's search.
 * What's refused comes back with each wrong field's error and what was
 * typed. A provider Archived, or whose Country changed, since the form
 * opened changes nothing, which the `clientAction` says.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const entities = context.get(entitiesDataContext);
  const { id } = params;
  const page = `/providers/${id}/overseas-basis${url.search}`;
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const written = await (async () => {
    switch (values.intent) {
      case "record-basis": {
        const parsed = overseasBasisInput.safeParse(values);
        return parsed.success
          ? entities.recordOverseasBasis(id, parsed.data)
          : invalid(fieldErrors(parsed.error, overseasBasisFields));
      }
      case "remove-basis":
        return entities.removeOverseasBasis(id);
      default:
        throw data(null, { status: 400 });
    }
  })();
  if (!("ok" in written)) return written;
  if (written.ok) return redirect(page);
  switch (written.failure) {
    case "notFound":
      throw data(null, { status: 404 });
    case "archived":
      return { refused: "it’s archived now", page };
    case "inUk":
    case "otherCountry":
      return { refused: "its country has changed", page };
    case "reviewDate":
      return invalid({ reviewDate: overseasBasisMessages.reviewDateRange });
  }
}

/**
 * Says what it did once it's done, naming the Payroll provider, or keeps the
 * form as it was, with an error toast, if it fails. What can't be tried
 * again says why, and shows the page as it is now.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(
    serverAction,
    request,
    "payrollProviderName",
  );
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t change the overseas basis of ${String(form.get("payrollProviderName"))}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

/**
 * The Payroll provider's Overseas basis tab (ADR 0118): whether files can
 * go to it, and the form to record, change or remove the ground they go on.
 * An Archived one's is read-only, and one in the UK needs none.
 */
export default function PayrollProviderOverseasBasis({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payrollProvider, overseasBasis, today } = loaderData;
  const { archived, country, name } = payrollProvider;
  useLeaveUnsaved();

  if (!needsOverseasBasis(country)) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>
          This payroll provider is in the UK, so it needs no overseas basis.
        </AlertTitle>
      </Alert>
    );
  }
  const inForce = overseasBasis !== null && isInForce(overseasBasis, today);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        The legal ground for sending files to a payroll provider in{" "}
        {countryName(country)}, as whoever handles data protection decided it.
        It must cover both UK and EU law.
      </p>
      <Alert role="note">
        {inForce ? (
          <InformationCircleIcon aria-hidden className="size-4" />
        ) : (
          <ExclamationTriangleIcon aria-hidden className="size-4" />
        )}
        <AlertTitle>
          {inForce
            ? `In force until the end of ${formatDate(overseasBasis.reviewDate)}.`
            : `${overseasBasis ? `It ended after ${formatDate(overseasBasis.reviewDate)}` : "None is recorded"}, so files can’t be sent to this payroll provider.`}
        </AlertTitle>
      </Alert>
      {archived ? (
        overseasBasis && <Details overseasBasis={overseasBasis} />
      ) : (
        <>
          <OverseasBasisForm
            // Each change to the basis, or the Country, starts it again.
            key={JSON.stringify([country, overseasBasis])}
            payrollProvider={payrollProvider}
            overseasBasis={overseasBasis}
            today={today}
            invalid={invalidIn(actionData)}
          />
          {overseasBasis && <RemoveOverseasBasis name={name} />}
        </>
      )}
    </div>
  );
}

/** An Archived Payroll provider's Overseas basis, which can't be changed. */
function Details({
  overseasBasis: { kind, reference, note },
}: {
  overseasBasis: OverseasBasis;
}) {
  const details = [
    ["Legal ground", overseasBasisKindNames[kind]],
    ["Reference", reference ?? "None"],
    ["Note", note ?? "None"],
  ];
  return (
    <dl className="flex max-w-xl flex-col gap-3 text-sm">
      {details.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
