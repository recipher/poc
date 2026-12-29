import {
  ChangesTab,
  countryValue,
  isOneOf,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { formatDate } from "@poc/ui/lib/date";
import { countryName } from "@poc/ui/lib/countries";
import { Link, useLocation } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  payrollProviderListSearchOf,
  payrollProviderTabSearchFor,
} from "../lib/payroll-provider-search";
import {
  payrollProviderKindNames,
  payrollProviderKinds,
} from "../lib/payroll-providers";
import {
  overseasBasisKindNames,
  type OverseasBasis,
} from "../lib/overseas-basis";
import type { PayrollProviderMember } from "../lib/payroll-provider-members";
import { closureChangeField, workedHolidayChangeField } from "../lib/closures";
import { tabPageOf } from "../lib/list-search";

import type { Route } from "./+types/payroll-provider-changes";

const fields = {
  name: { label: "Name" },
  kind: {
    label: "Kind",
    format: (value) =>
      isOneOf(payrollProviderKinds, value)
        ? payrollProviderKindNames[value]
        : rawValue(value),
  },
  country: { label: "Country", format: countryValue },
  region: { label: "Region", format: regionValue },
  archived: { label: "Archived", format: yesNo },
  domains: { label: "Email domains", format: listValue },
  members: { label: "Members", format: listValue },
  overseasBasis: { label: "Overseas basis", format: overseasBasisValue },
  closure: closureChangeField,
  workedHoliday: workedHolidayChangeField,
} satisfies Record<string, ChangeField>;

function listValue(value: unknown) {
  if (!Array.isArray(value)) return rawValue(value);
  if (value.length === 0) return "None";
  return (
    <ul className="flex flex-col gap-1">
      {(value as (string | PayrollProviderMember)[]).map((each) => {
        const text =
          typeof each === "string"
            ? each
            : `${each.email}, until ${formatDate(each.endsOn)}`;
        return (
          <li key={text} className="break-all">
            {text}
          </li>
        );
      })}
    </ul>
  );
}

function overseasBasisValue(value: unknown) {
  if (value == null) return "None";
  const { kind, country, reviewDate, reference, note } = value as OverseasBasis;
  return (
    <span className="flex flex-col gap-1 break-words">
      <span>
        {overseasBasisKindNames[kind]}, for {countryName(country)}, until{" "}
        {formatDate(reviewDate)}
      </span>
      {reference && <span>Reference: {reference}</span>}
      {note && <span className="whitespace-pre-line">Note: {note}</span>}
    </span>
  );
}

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return context
    .get(entitiesDataContext)
    .listPayrollProviderChanges(params.id, {
      page: tabPageOf(url.search, "changes-page"),
    });
}

export default function PayrollProviderChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      showArchiveFields
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) =>
        pathname +
        payrollProviderTabSearchFor(
          payrollProviderListSearchOf(search),
          "changes-page",
          to,
        )
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
