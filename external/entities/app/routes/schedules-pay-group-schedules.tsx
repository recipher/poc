import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import { data } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { payDateMilestone } from "../lib/milestone-sets";
import {
  dayLabel,
  payPeriodLabel,
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods";

import type { Route } from "./+types/schedules-pay-group-schedules";

/**
 * The Pay group's Pay periods, from the one containing today (UTC) to the
 * last starting by the end of next calendar year, each with its label and
 * its Draft's dates, if it has one, and
 * its Milestone set's latest version's Milestones, the grid's columns: the
 * Pay date alone should it have no set. Not found for an unknown or
 * malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, milestoneSet } = found;
  const drafts = new Map(
    (await entities.listDrafts(payGroup.id)).map((draft) => [
      draft.first,
      Object.fromEntries(
        draft.dates.map(({ milestone, landed }) => [
          milestone,
          dayLabel(landed),
        ]),
      ),
    ]),
  );
  const milestones = milestoneSet?.version.milestones ?? [payDateMilestone];
  return {
    columns: milestones.map(({ name, side }) => ({
      name,
      payDate: side === "pay-date",
    })),
    periods: schedulablePayPeriods(payGroup, todayInUtc()).map((period) => ({
      first: period.first,
      label: payPeriodLabel(period, payGroup.frequency),
      // Its Draft's landed dates, by Milestone, if it has one.
      draft: drafts.get(period.first),
    })),
  };
}

/**
 * The Schedules tab's grid: one row per Pay period, by its label, and a
 * column per Milestone of the version, the Pay date's shaded. A period
 * with a Draft shows its landed dates, with an amber status stripe; one
 * with no Schedule is greyed, its dates blank. The status cell says which.
 */
export default function SchedulesPayGroupSchedules({
  loaderData,
}: Route.ComponentProps) {
  const { columns, periods } = loaderData;
  return (
    <Table aria-label="Schedules" className="rounded-md border">
      <TableHeader>
        <TableRow>
          <TableHead className="w-1 p-0">
            <span className="sr-only">Status</span>
          </TableHead>
          <TableHead>Pay period</TableHead>
          {columns.map((column) => (
            <TableHead
              key={column.name}
              data-pay-date={column.payDate || undefined}
              className={cn(column.payDate && "bg-muted/50")}
            >
              {column.name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {periods.map((period) => {
          const status = period.draft ? "Draft" : "No schedule";
          return (
            <TableRow
              key={period.first}
              data-status={period.draft ? "draft" : "none"}
              className={cn(
                !period.draft && "bg-muted/40 text-muted-foreground",
              )}
            >
              <TableCell
                className={cn("w-1 p-0", period.draft && "bg-amber-500")}
              >
                <span className="sr-only">{status}</span>
              </TableCell>
              <TableCell
                data-pay-period
                title={status}
                className="font-medium whitespace-nowrap"
              >
                {period.label}
              </TableCell>
              {columns.map((column) => (
                <TableCell
                  key={column.name}
                  className={cn(
                    "whitespace-nowrap",
                    column.payDate && "bg-muted/50",
                  )}
                >
                  {period.draft?.[column.name]}
                </TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
