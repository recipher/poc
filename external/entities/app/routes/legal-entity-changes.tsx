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

import { requireAdministrator } from "../lib/fga.server";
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

/** Whether `value` is a Pay date rule, as far as its kind says. */
const isPayDateRule = (value: unknown): value is PayDateRule =>
  typeof value === "object" &&
  value !== null &&
  isOneOf(payDateRuleKinds, (value as { kind?: unknown }).kind);

/**
 * A Legal Entity's fields, labelled and in order, as its page shows them,
 * then its Pay groups': the Pay frequency and rule in words, as the Pay
 * groups tab shows them, and the period start as its weekday and date.
 * Belongs to, which only the Added Change holds, shows as "Internal" or by
 * the Account's current name in Entities' Copy of `accounts` (its id if the
 * Copy hasn't heard of it). The Payroll provider, recorded by id, shows by
 * its current name among `payrollProviders` (its id if there's none), or,
 * for a Pay group that follows its Legal Entity's, "Same as legal entity".
 * The Operations team, recorded by id, shows by its current name among
 * `operationsTeams` (its id if there's none), or None.
 * A Pay group's Milestone set shows as recorded: "Default", or the name of
 * the set it named. Archived is both's. A Closure added or removed shows
 * by its date and name, a Worked Holiday by its date.
 */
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
    // "Default", or the name of the set it named, as it was then.
    milestoneSet: { label: "Milestone set" },
    archived: { label: "Archived", format: yesNo },
    closure: closureChangeField,
    workedHoliday: workedHolidayChangeField,
  } satisfies Record<string, ChangeField>;
}

/**
 * A page of the Legal Entity's History, its Pay groups' and their
 * Supplementary cycles', `changes-page`, each Pay group Change named by
 * the Pay group's current name, each cycle's by the cycle's and its Pay
 * group's current names, and
 * Entities' Copy of Accounts, to name whom it belongs to, its Payroll
 * providers and Operations teams, to name each it's had. Its page 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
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
    accounts,
    payrollProviders,
    operationsTeams,
  };
}

/**
 * A Pay group's or Supplementary cycle's Change's fields, but whose it is:
 * its Legal Entity's, or its Pay group's, which the subject says.
 */
function withoutOwner(fields: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key]) => key !== "legalEntityId" && key !== "payGroupId",
    ),
  );
}

/**
 * The Legal Entity's Changes tab: a page of its History, its Pay groups'
 * and their Supplementary cycles', newest first, Archive and Restore with their Archived field. Its page is
 * `changes-page`, which only its own Pager sets.
 */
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
      // Archive and Restore show Archived Yes or No, as Edit shows its fields.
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
