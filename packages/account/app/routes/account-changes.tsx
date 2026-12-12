import { accountFields, type AccountMember } from "@poc/events";
import {
  ChangesTab,
  countryValue,
  dateValue,
  isOneOf,
  labelled,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { formatDate, isDate } from "@poc/ui/lib/date";
import { viewableRecord } from "@poc/fga/react-router.server";
import { Link, useLocation } from "react-router";

import { accountRoles, accountStatuses, plans } from "../../db/values.ts";
import { PlanBadge, StatusBadge } from "../components/badges";
import { RoleBadges } from "../components/member-forms";
import { accountDataContext, type Account } from "../data/accounts.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";

import type { Route } from "./+types/account-changes";

/**
 * An Account's fields, labelled and in order as `@poc/events` gives them,
 * shown as the page's header shows them, then whether it's Archived.
 */
const fields = {
  ...labelled(accountFields),
  plan: {
    label: accountFields.plan,
    format: (value) =>
      isOneOf(plans, value) ? <PlanBadge plan={value} /> : rawValue(value),
  },
  status: {
    label: accountFields.status,
    format: (value) =>
      isOneOf(accountStatuses, value) ? (
        <StatusBadge status={value} />
      ) : (
        rawValue(value)
      ),
  },
  country: { label: accountFields.country, format: countryValue },
  region: { label: accountFields.region, format: regionValue },
  customerSince: { label: accountFields.customerSince, format: dateValue },
  members: { label: accountFields.members, format: membersValue },
  closures: { label: accountFields.closures, format: daysValue },
  workedHolidays: { label: accountFields.workedHolidays, format: daysValue },
  archived: { label: "Archived", format: yesNo },
} satisfies Record<
  Exclude<keyof Account, "id"> | "members" | "closures" | "workedHolidays",
  ChangeField
>;

const shortWeekday = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});

/** Whether `value` is a Closure or Worked Holiday, as a Change holds one. */
const isDay = (value: unknown): value is { date: string; name?: unknown } =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { date?: unknown }).date === "string" &&
  isDate((value as { date: string }).date);

/**
 * An Account's Closures or Worked Holidays as a Change holds them (ADR
 * 0063): each by its weekday and date, a Closure with its name if it has
 * one, "Thu 24 Dec 2026 · Christmas Eve", one to a line, or None.
 */
function daysValue(value: unknown) {
  if (!Array.isArray(value) || !value.every(isDay)) return rawValue(value);
  if (value.length === 0) return "None";
  return (
    <ul className="flex flex-col gap-1">
      {value.map(({ date, name }) => (
        <li key={date}>
          {shortWeekday.format(new Date(`${date}T00:00:00Z`))}{" "}
          {formatDate(date)}
          {typeof name === "string" && ` · ${name}`}
        </li>
      ))}
    </ul>
  );
}

/**
 * An Account's members as a Change holds them: each email with its roles,
 * one to a line, or None.
 */
function membersValue(value: unknown) {
  if (!Array.isArray(value)) return rawValue(value);
  if (value.length === 0) return "None";
  return (
    <ul className="flex flex-col gap-1">
      {(value as AccountMember[]).map(({ email, roles }) => (
        <li key={email} className="flex flex-wrap items-center gap-2">
          <span className="break-all">{email}</span>
          <RoleBadges
            roles={roles.filter((role) => isOneOf(accountRoles, role))}
          />
        </li>
      ))}
    </ul>
  );
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  await viewableRecord(context, `account:${params.id}`);
  const page = tabPageOf(new URL(request.url).search, "changes-page");
  return context.get(accountDataContext).listChanges(params.id, { page });
}

/**
 * The Account's Changes tab: a page of its History, newest first. Its page
 * is `changes-page`, which only its own Pager sets.
 */
export default function AccountChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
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
