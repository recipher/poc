import {
  ChangesTab,
  countryValue,
  isOneOf,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { isDate } from "@poc/ui/lib/date";
import { Link, useLocation } from "react-router";

import { requireManager } from "../lib/legal-entity-access.server";
import {
  entitiesDataContext,
  type AccountListing,
} from "../data/legal-entities.server";
import { closureChangeField, workedHolidayChangeField } from "../lib/closures";
import type { OperationsTeam } from "../lib/operations-teams";
import type { PayrollProvider } from "../lib/payroll-providers";
import {
  followsLegalEntity,
  formatWeekdayDate,
  payDateRuleInWords,
  payDateRuleKinds,
  payFrequencies,
  payFrequencyNames,
  type PayDateRule,
} from "../lib/pay-groups";
import { tabPageOf } from "../lib/list-search";
import { listSearchOf, tabSearchFor } from "../lib/search";

import type { Route } from "./+types/legal-entity-changes";

const isPayDateRule = (value: unknown): value is PayDateRule =>
  typeof value === "object" &&
  value !== null &&
  isOneOf(payDateRuleKinds, (value as { kind?: unknown }).kind);

function fieldsOf(
  accounts: readonly AccountListing[],
  payrollProviders: readonly PayrollProvider[],
  operationsTeams: readonly OperationsTeam[],
) {
  return {
    belongsTo: {
      label: "Belongs to",
      format: (value) =>
        value === "internal"
          ? "Internal"
          : typeof value === "string"
            ? (accounts.find(({ id }) => id === value)?.name ?? value)
            : rawValue(value),
    },
    legalName: { label: "Legal name" },
    country: { label: "Country", format: countryValue },
    region: { label: "Region", format: regionValue },
    payrollProviderId: {
      label: "Payroll provider",
      format: (value) =>
        value === followsLegalEntity
          ? "Same as legal entity"
          : typeof value === "string"
            ? (payrollProviders.find(({ id }) => id === value)?.name ?? value)
            : rawValue(value),
    },
    operationsTeamId: {
      label: "Operations team",
      format: (value) =>
        value === null
          ? "None"
          : typeof value === "string"
            ? (operationsTeams.find(({ id }) => id === value)?.name ?? value)
            : rawValue(value),
    },
    registrationNumber: {
      label: "Registration number",
      format: (value) => (value === null ? "None" : rawValue(value)),
    },
    name: { label: "Name" },
    frequency: {
      label: "Pay frequency",
      format: (value) =>
        isOneOf(payFrequencies, value)
          ? payFrequencyNames[value]
          : rawValue(value),
    },
    periodStart: {
      label: "Period start",
      format: (value) =>
        value === null
          ? "None"
          : typeof value === "string" && isDate(value)
            ? formatWeekdayDate(value)
            : rawValue(value),
    },
    rule: {
      label: "Pay date rule",
      format: (value) =>
        isPayDateRule(value) ? payDateRuleInWords(value) : rawValue(value),
    },
    milestoneSet: { label: "Milestone set" },
    archived: { label: "Archived", format: yesNo },
    closure: closureChangeField,
    workedHoliday: workedHolidayChangeField,
  } satisfies Record<string, ChangeField>;
}

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireManager(context, {
    by: "legalEntity",
    legalEntityId: params.id,
  });
  const entities = context.get(entitiesDataContext);
  const page = tabPageOf(url.search, "changes-page");
  const [
    { changes, ...pages },
    payGroups,
    cycles,
    accounts,
    payrollProviders,
    operationsTeams,
  ] = await Promise.all([
    entities.listChanges(params.id, { page }),
    entities.listPayGroups(params.id),
    entities.listSupplementaryCycles(params.id),
    entities.listAccounts(),
    entities.listPayrollProviders(),
    entities.listOperationsTeams(),
  ]);
  const names = new Map(payGroups.map(({ id, name }) => [id, name]));
  const cyclesById = new Map(cycles.map((cycle) => [cycle.id, cycle]));
  // Only those the Changes name: whoever manages it may see no others.
  const named = new Set(
    changes.flatMap(({ before, after }) =>
      [before, after].flatMap((fields) =>
        fields
          ? [
              fields.belongsTo,
              fields.payrollProviderId,
              fields.operationsTeamId,
            ]
          : [],
      ),
    ),
  );
  const isNamed = ({ id }: { id: string }) => named.has(id);
  return {
    ...pages,
    changes: changes.map(({ record, recordId, before, after, ...change }) => {
      if (record === "pay-group") {
        return {
          ...change,
          subject: `Pay group ${names.get(recordId) ?? recordId}`,
          // Whose it is never changes, and the page says already.
          before: before && withoutOwner(before),
          after: withoutOwner(after),
        };
      }
      if (record === "supplementary-cycle") {
        const cycle = cyclesById.get(recordId);
        return {
          ...change,
          subject: cycle
            ? `Supplementary cycle ${cycle.name}, of ${names.get(cycle.payGroupId) ?? cycle.payGroupId}`
            : `Supplementary cycle ${recordId}`,
          before: before && withoutOwner(before),
          after: withoutOwner(after),
        };
      }
      return { ...change, before, after };
    }),
    accounts: accounts.filter(isNamed),
    payrollProviders: payrollProviders.filter(isNamed),
    operationsTeams: operationsTeams.filter(isNamed),
  };
}

function withoutOwner(fields: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key]) => key !== "legalEntityId" && key !== "payGroupId",
    ),
  );
}

export default function LegalEntityChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages, accounts, payrollProviders, operationsTeams } =
    loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fieldsOf(accounts, payrollProviders, operationsTeams)}
      showArchiveFields
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) =>
        pathname + tabSearchFor(listSearchOf(search), "changes-page", to)
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
