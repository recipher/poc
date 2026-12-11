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
  payPeriodLabel,
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods";

import type { Route } from "./+types/schedules-pay-group-schedules";

/**
 * The Pay group's Pay periods, from the one containing today (UTC) to the
 * last starting by the end of next calendar year, each with its label, and
 * its Milestone set's latest version's Milestones, the grid's columns: the
 * Pay date alone should it have no set. Not found for an unknown or
 * malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const found = await context
    .get(entitiesDataContext)
    .findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, milestoneSet } = found;
  const milestones = milestoneSet?.version.milestones ?? [payDateMilestone];
  return {
    columns: milestones.map(({ name, side }) => ({
      name,
      payDate: side === "pay-date",
    })),
    periods: schedulablePayPeriods(payGroup, todayInUtc()).map((period) => ({
      first: period.first,
      label: payPeriodLabel(period, payGroup.frequency),
    })),
  };
}

/**
 * The Schedules tab's grid: one row per Pay period, by its label, and a
 * column per Milestone of the version, the Pay date's shaded. A period
 * with no Schedule, which is every one until Schedules are stored, is
 * greyed, its dates blank, and its status cell says "No schedule".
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
        {periods.map((period) => (
          <TableRow
            key={period.first}
            data-status="none"
            className="bg-muted/40 text-muted-foreground"
          >
            <TableCell className="w-1 p-0">
              <span className="sr-only">No schedule</span>
            </TableCell>
            <TableCell
              data-pay-period
              title="No schedule"
              className="font-medium whitespace-nowrap"
            >
              {period.label}
            </TableCell>
            {columns.map((column) => (
              <TableCell
                key={column.name}
                className={cn(column.payDate && "bg-muted/50")}
              />
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
