import { ChangesTab, rawValue, yesNo } from "@poc/ui/patterns/changes-tab";
import { formatDate, isDate } from "@poc/ui/lib/date";
import { data, Link, useLocation } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { discardReasons } from "../data/schedule-records.server";
import { requirePayGroupManager } from "../lib/legal-entity-access.server";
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
import { type PayFrequency } from "../lib/pay-groups";
import { scheduleKeyOf } from "../lib/schedules/schedule-keys";

import type { Route } from "./+types/schedules-pay-group-changes";

const kindLabels: Record<string, string> = {
  generated: "Generated",
  approved: "Approved",
  discarded: "Discarded",
};

/**
 * Why Drafts were discarded, with the glossary's capitals: a Change keeps its
 * reason as `discardReasons` words it, and those stored never change.
 */
const reasonLabels: Partial<Record<string, string>> = {
  [discardReasons.payGroupArchived]: "Pay group Archived",
  [discardReasons.legalEntityArchived]: "Legal Entity Archived",
  [discardReasons.supplementaryCycleArchived]: "Supplementary cycle Archived",
  [discardReasons.offCycleArchived]: "Off-cycle Archived",
  [discardReasons.structureChanged]: "Pay frequency or Period start changed",
};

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

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requirePayGroupManager(context, params.payGroupId);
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
          reason:
            change.reason && (reasonLabels[change.reason] ?? change.reason),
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

function withoutOwner(fields: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => key !== "payGroupId"),
  );
}

export default function SchedulesPayGroupChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages, size, total } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      size={size}
      total={total}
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
              ? formatDate(value, { weekday: true })
              : rawValue(value),
        },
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
