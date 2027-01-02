import { formatDate } from "@poc/ui/lib/date";
import { BackLink } from "@poc/ui/patterns/back-link";
import {
  type ChangeField,
  ChangesTab,
  countryValue,
  rawValue,
  yesNo,
} from "@poc/ui/patterns/changes-tab";
import { data, Link, useLocation } from "react-router";

import { YearlyAdditionNotFound } from "../components/not-found";
import { TimePage } from "../components/time-header";
import { entitlementsDataContext } from "../data/entitlements.server";
import { isIsoDate } from "../lib/days";
import type { LeaveYearUnit } from "../lib/policies";
import { pageOfRequest } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { requirePolicies } from "../lib/sections.server";
import { countedText } from "../lib/units";

import type { Route } from "./+types/yearly-addition-history";

export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requirePolicies(context);
  const found = await context
    .get(entitlementsDataContext)
    .yearlyAdditionHistory(params.id, pageOfRequest(request));
  if (!found) throw data(null, { status: 404 });
  return found;
}

export function meta() {
  return [{ title: "Yearly addition" }];
}

/** Said by the page's heading, or by the amount. */
const saidElsewhere = new Set([
  "workerId",
  "typeId",
  "unit",
  "dayCount",
  "restDay",
]);

const shownFields = (fields: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(fields).filter(([field]) => !saidElsewhere.has(field)),
  );

const yearFrom = (none: string) => (value: unknown) => {
  if (value === null) return none;
  return typeof value === "string" && isIsoDate(value)
    ? `from ${formatDate(value)}`
    : rawValue(value);
};

const fieldsIn = (unit: LeaveYearUnit): Record<string, ChangeField> => ({
  days: {
    label: "Amount",
    format: (value) =>
      typeof value === "number"
        ? `+${countedText(value, unit)}`
        : rawValue(value),
  },
  firstYearStart: { label: "First Leave year", format: yearFrom("—") },
  lastYearStart: { label: "Last Leave year", format: yearFrom("No end") },
  reason: { label: "Reason" },
  country: { label: "Country", format: countryValue },
  stopped: { label: "Stopped", format: yesNo },
});

/** A Yearly addition's History: each Change, with what it was and became. */
export default function YearlyAdditionHistory({
  loaderData: {
    workerId,
    workerName,
    typeName,
    unit,
    changes,
    page,
    pages,
    size,
    total,
  },
}: Route.ComponentProps) {
  const { pathname } = useLocation();
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col gap-4 p-6">
      <BackLink
        place={`${workerName}’s Entitlements`}
        renderLink={(props) => (
          <Link
            to={`${sectionPaths.entitlements}?worker=${workerId}`}
            {...props}
          />
        )}
      />
      <h2 className="text-xl font-semibold">
        {workerName}’s Yearly addition to {typeName}
      </h2>
      <div className="max-w-3xl">
        <ChangesTab
          changes={changes.map((change) => ({
            ...change,
            before: change.before && shownFields(change.before),
            after: shownFields(change.after),
          }))}
          page={page}
          pages={pages}
          size={size}
          total={total}
          fields={fieldsIn(unit)}
          href={(to) => `${pathname}?page=${to}`}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      </div>
    </TimePage>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col gap-4 p-6">
      <BackLink
        place="Entitlements"
        renderLink={(props) => (
          <Link to={sectionPaths.entitlements} {...props} />
        )}
      />
      <YearlyAdditionNotFound error={error} />
    </TimePage>
  );
}
