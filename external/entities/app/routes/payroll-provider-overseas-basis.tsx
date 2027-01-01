import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { DetailList } from "@poc/ui/components/detail-list";
import { countryName } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "@poc/ui/react-router";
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
import { readForm } from "../lib/form-values.server";
import {
  isInForce,
  needsOverseasBasis,
  overseasBasisFields,
  overseasBasisKindNames,
  overseasBasisMessages,
  type OverseasBasis,
} from "../lib/overseas-basis";
import { payrollProvidersPath } from "../lib/payroll-provider-search";
import { nameIn, recordToasts } from "../lib/record-toasts";
import { todayInUk } from "../lib/uk-days";

import type { Route } from "./+types/payroll-provider-overseas-basis";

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

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);
  const entities = context.get(entitiesDataContext);
  const { id } = params;
  const page = `${payrollProvidersPath}/${id}/overseas-basis${url.search}`;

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
      return { refused: "it’s Archived now", page };
    case "inUk":
    case "otherCountry":
      return { refused: "its Country has changed", page };
    case "reviewDate":
      return invalid({ reviewDate: overseasBasisMessages.reviewDateRange });
  }
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const submitted = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, recordToasts);
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t change the Overseas basis of ${nameIn(submitted)}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

export default function PayrollProviderOverseasBasis({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payrollProvider, overseasBasis, today } = loaderData;
  const { archived, country, name } = payrollProvider;
  useLeaveUnsaved();

  if (!needsOverseasBasis(country)) {
    return (
      <p className="text-sm">
        This Payroll provider is in the UK, so it needs no Overseas basis.
      </p>
    );
  }
  const inForce = overseasBasis !== null && isInForce(overseasBasis, today);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        The legal ground for sending files to a Payroll provider in{" "}
        {countryName(country)}, as whoever handles data protection decided it.
        It must cover both UK and EU law.
      </p>
      <Alert role="note" tone={inForce ? "neutral" : "warning"}>
        <AlertTitle>
          {inForce
            ? `In force until the end of ${formatDate(overseasBasis.reviewDate)}.`
            : `${overseasBasis ? `It ended after ${formatDate(overseasBasis.reviewDate)}` : "None is recorded"}, so files can’t be sent to this Payroll provider.`}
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

function Details({
  overseasBasis: { kind, reference, note },
}: {
  overseasBasis: OverseasBasis;
}) {
  return (
    <DetailList
      details={[
        { label: "Legal ground", value: overseasBasisKindNames[kind] },
        { label: "Reference", value: reference ?? "None yet" },
        {
          label: "Note",
          value: (
            <span className="whitespace-pre-line">{note ?? "None yet"}</span>
          ),
        },
      ]}
    />
  );
}
