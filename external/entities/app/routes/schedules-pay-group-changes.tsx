import { ChangesTab, rawValue, yesNo } from "@poc/ui/components/changes-tab";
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
import { formatWeekdayDate, type PayFrequency } from "../lib/pay-groups";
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
 * Supplementary cycle's name, should it be one's (`cycles`), or its
 * Off-cycle's name (`offCycles`); the record id itself should it name no
 * period of a known Cycle, nor a known Off-cycle.
 */
function subjectOf(
  payGroup: PayPeriodStructure & { id: string; frequency: PayFrequency },
  cycles: ReadonlyMap<
    string,
    PayPeriodStructure & { name: string; frequency: PayFrequency }
  >,
  offCycles: ReadonlyMap<string, { name: string }>,
  recordId: string,
) {
  const key = scheduleKeyOf(payGroup.id, recordId);
  if (key?.kind === "off-cycle") {
    const offCycle = offCycles.get(key.offCycle.offCycleId);
    return offCycle ? `Off-cycle ${offCycle.name}` : recordId;
  }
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
 * A page of the Pay group's Schedules' History, every Cycle's and
 * Off-cycle's, and its Off-cycles' own, `changes-page`, each Schedule
 * Change headed by its period's label, after its Supplementary cycle's
 * name for one of its, or by its Off-cycle's name, with its dates by
 * Milestone, and each Off-cycle's own by its name, with its fields. A
 * discarded Change's Draft's dates go to nothing. Not found for an unknown
 * or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  // A Pay group's History, as a Legal Entity's, is an Administrator's alone.
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [found, { changes, ...pages }, cycles, offCycles] = await Promise.all([
    entities.findSchedulePayGroup(params.payGroupId),
    entities.listScheduleChanges(params.payGroupId, {
      page: tabPageOf(url.search, "changes-page"),
    }),
    entities.listPayGroupCycles(params.payGroupId),
    entities.listPayGroupOffCycles(params.payGroupId),
  ]);
  if (!found) throw data(null, { status: 404 });
  const cyclesById = new Map(cycles.map((cycle) => [cycle.id, cycle]));
  const offCyclesById = new Map(
    offCycles.map((offCycle) => [offCycle.id, offCycle]),
  );
  return {
    ...pages,
    changes: changes.map(
      ({ record, recordId, kind, before, after, ...change }) => {
        if (record === "off-cycle") {
          return {
            ...change,
            kind,
            subject: `Off-cycle ${offCyclesById.get(recordId)?.name ?? recordId}`,
            // Whose it is never changes, and the page says already.
            before: before && withoutOwner(before),
            after: withoutOwner(after),
          };
        }
        // `@poc/history`'s kinds don't include Schedules' own.
        const scheduleKind: string = kind;
        const was = before && fieldsOf(before);
        return {
          ...change,
          kind: kindLabels[scheduleKind] ?? scheduleKind,
          subject: subjectOf(
            found.payGroup,
            cyclesById,
            offCyclesById,
            recordId,
          ),
          before: was,
          after:
            scheduleKind === "discarded" && was
              ? Object.fromEntries(Object.keys(was).map((key) => [key, null]))
              : fieldsOf(after),
        };
      },
    ),
  };
}

/** An Off-cycle's Change's fields, but whose it is, which the page says. */
function withoutOwner(fields: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => key !== "payGroupId"),
  );
}

/**
 * The Pay group's Changes tab: a page of its Schedules' History, every
 * period's and Off-cycle's, and its Off-cycles' own, newest first, as a
 * Legal Entity's Changes tab lists its own.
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
        name: { label: "Name" },
        payDate: {
          label: "Pay date",
          format: (value) =>
            typeof value === "string" && isDate(value)
              ? formatWeekdayDate(value)
              : rawValue(value),
        },
        // "Default", or the name of the set it named, as it was then.
        milestoneSet: { label: "Milestone set" },
        archived: { label: "Archived", format: yesNo },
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
