import { ChangesTab, rawValue } from "@poc/ui/components/changes-tab";
import { isDate } from "@poc/ui/lib/date";
import { data, Link, useLocation } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { requireAdministrator } from "../lib/administrator.server";
import { tabPageOf } from "../lib/list-search";
import {
  scheduleListSearchOf,
  scheduleTabSearchFor,
} from "../lib/schedule-search";
import {
  dayLabel,
  payPeriodContaining,
  payPeriodLabel,
  type PayPeriodStructure,
} from "../lib/schedules/pay-periods";
import type { PayFrequency } from "../lib/pay-groups";

import type { Route } from "./+types/schedules-pay-group-changes";

/** Each Schedule Change kind's label, as the other kinds' are. */
const kindLabels: Record<string, string> = {
  generated: "Generated",
  approved: "Approved",
  discarded: "Discarded",
};

/** A Schedule's date as its Change holds it. */
interface ChangeDate {
  milestone: string;
  landed: string;
}

const isChangeDates = (value: unknown): value is ChangeDate[] =>
  Array.isArray(value) &&
  value.every(
    (date: unknown) =>
      typeof date === "object" &&
      date !== null &&
      typeof (date as ChangeDate).milestone === "string" &&
      typeof (date as ChangeDate).landed === "string" &&
      isDate((date as ChangeDate).landed),
  );

/**
 * A Schedule Change's fields as the tab lists them: its version, should
 * it be one, then each Milestone's landed date, `Wed 30 Dec`, by the
 * Milestone's name. Anything else, from another deploy say, as it is.
 */
function fieldsOf({ dates, ...rest }: Record<string, unknown>) {
  if (!isChangeDates(dates))
    return dates === undefined ? rest : { ...rest, dates };
  return {
    ...rest,
    ...Object.fromEntries(
      dates.map(({ milestone, landed }) => [milestone, dayLabel(landed)]),
    ),
  };
}

/**
 * A Schedule's period, by its record id's first day, labelled as the grid
 * labels it; the record id itself should it hold no first day.
 */
function periodOf(
  recordId: string,
  structure: PayPeriodStructure & { frequency: PayFrequency },
) {
  const first = recordId.slice(recordId.indexOf("/") + 1);
  return isDate(first)
    ? payPeriodLabel(payPeriodContaining(structure, first), structure.frequency)
    : recordId;
}

/**
 * A page of the Pay group's Schedules' History, `changes-page`, each
 * Change headed by its period's label, with its dates by Milestone. A
 * discarded Change's Draft's dates go to nothing. Not found for an unknown
 * or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  // A Pay group's History, as a Legal Entity's, is an Administrator's alone.
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [found, { changes, ...pages }] = await Promise.all([
    entities.findSchedulePayGroup(params.payGroupId),
    entities.listScheduleChanges(params.payGroupId, {
      page: tabPageOf(url.search, "changes-page"),
    }),
  ]);
  if (!found) throw data(null, { status: 404 });
  return {
    ...pages,
    changes: changes.map(({ recordId, kind, before, after, ...change }) => {
      // `@poc/history`'s kinds don't include Schedules' own.
      const scheduleKind: string = kind;
      const was = before && fieldsOf(before);
      return {
        ...change,
        kind: kindLabels[scheduleKind] ?? scheduleKind,
        subject: periodOf(recordId, found.payGroup),
        before: was,
        after:
          scheduleKind === "discarded" && was
            ? Object.fromEntries(Object.keys(was).map((key) => [key, null]))
            : fieldsOf(after),
      };
    }),
  };
}

/**
 * The Pay group's Changes tab: a page of its Schedules' History, every
 * period's, newest first, as a Legal Entity's Changes tab lists its own.
 */
export default function SchedulesPayGroupChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={{
        number: {
          label: "Version",
          format: (value) =>
            typeof value === "number" ? String(value) : rawValue(value),
        },
      }}
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) =>
        pathname +
        scheduleTabSearchFor(scheduleListSearchOf(search), "changes-page", to)
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
