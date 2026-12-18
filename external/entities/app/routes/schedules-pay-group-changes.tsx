import { ChangesTab, rawValue } from "@poc/ui/components/changes-tab";
import { isDate } from "@poc/ui/lib/date";
import { data, Link, useLocation } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { requireAdministrator } from "../lib/fga.server";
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
import { scheduleKeyOf } from "../lib/schedules/schedule-keys";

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
 * A Schedule Change's heading, by its record id: its period, labelled as
 * the timeline labels it, by its Cycle's own Pay frequency, after its
 * Supplementary cycle's name, should it be one's (`cycles`); the record
 * id itself should it name no period of a known Cycle.
 */
function subjectOf(
  payGroup: PayPeriodStructure & { id: string; frequency: PayFrequency },
  cycles: ReadonlyMap<
    string,
    PayPeriodStructure & { name: string; frequency: PayFrequency }
  >,
  recordId: string,
) {
  const key = scheduleKeyOf(payGroup.id, recordId);
  if (!key || !isDate(key.first)) return recordId;
  const cycle =
    key.cycle.kind === "supplementary"
      ? cycles.get(key.cycle.supplementaryCycleId)
      : undefined;
  if (key.cycle.kind === "supplementary" && !cycle) return recordId;
  const structure = cycle ?? payGroup;
  const label = payPeriodLabel(
    payPeriodContaining(structure, key.first),
    structure.frequency,
  );
  return cycle ? `${cycle.name} · ${label}` : label;
}

/**
 * A page of the Pay group's Schedules' History, every Cycle's,
 * `changes-page`, each Change headed by its period's label, after its
 * Supplementary cycle's name for one of its, with its dates by Milestone. A
 * discarded Change's Draft's dates go to nothing. Not found for an unknown
 * or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  // A Pay group's History, as a Legal Entity's, is an Administrator's alone.
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [found, { changes, ...pages }, cycles] = await Promise.all([
    entities.findSchedulePayGroup(params.payGroupId),
    entities.listScheduleChanges(params.payGroupId, {
      page: tabPageOf(url.search, "changes-page"),
    }),
    entities.listPayGroupCycles(params.payGroupId),
  ]);
  if (!found) throw data(null, { status: 404 });
  const cyclesById = new Map(cycles.map((cycle) => [cycle.id, cycle]));
  return {
    ...pages,
    changes: changes.map(({ recordId, kind, before, after, ...change }) => {
      // `@poc/history`'s kinds don't include Schedules' own.
      const scheduleKind: string = kind;
      const was = before && fieldsOf(before);
      return {
        ...change,
        kind: kindLabels[scheduleKind] ?? scheduleKind,
        subject: subjectOf(found.payGroup, cyclesById, recordId),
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
