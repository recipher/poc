import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";

import type { LeavesRow } from "../lib/leaves-text";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";

const cell = "py-1 pr-2 pl-0 last:pr-0";

export function LeavesTable({ rows }: { rows: readonly LeavesRow[] }) {
  return (
    <Table
      aria-label="What it leaves of each Leave year"
      className="my-1 text-xs tabular-nums"
    >
      <TableHeader>
        <PlainRow>
          {["Leave year", "Has", "This takes", "Leaves"].map((heading) => (
            <PlainHead
              key={heading}
              scope="col"
              className={cn(cell, "font-normal text-muted-foreground")}
            >
              {heading}
            </PlainHead>
          ))}
        </PlainRow>
      </TableHeader>
      <TableBody>
        {rows.map(
          ({ leaveYear, has, expected, stepToCome, takes, leaves, over }) => (
            <PlainRow key={leaveYear}>
              <PlainHead scope="row" className={cn(cell, "font-normal")}>
                {leaveYear}
              </PlainHead>
              <PlainCell className={cell}>
                {has}
                {expected && (
                  <span className="block text-muted-foreground">expected</span>
                )}
                {stepToCome && (
                  <span className="block text-muted-foreground">
                    {stepToCome}
                  </span>
                )}
              </PlainCell>
              <PlainCell className={cell}>{takes}</PlainCell>
              <PlainCell
                className={cn(cell, over && "font-medium text-warning-text")}
              >
                {leaves}
              </PlainCell>
            </PlainRow>
          ),
        )}
      </TableBody>
    </Table>
  );
}
