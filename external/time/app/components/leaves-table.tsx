import { cn } from "@poc/ui/lib/utils";

import type { LeavesRow } from "../lib/leaves-text";

export function LeavesTable({ rows }: { rows: readonly LeavesRow[] }) {
  return (
    <table
      aria-label="What it leaves of each Leave year"
      className="my-1 w-full text-xs tabular-nums"
    >
      <thead className="text-left text-muted-foreground">
        <tr>
          {["Leave year", "Has", "This takes", "Leaves"].map((heading) => (
            <th
              key={heading}
              scope="col"
              className="py-1 pr-2 font-normal last:pr-0"
            >
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(
          ({ leaveYear, has, expected, stepToCome, takes, leaves, over }) => (
            <tr key={leaveYear} className="border-t align-top">
              <th scope="row" className="py-1 pr-2 text-left font-normal">
                {leaveYear}
              </th>
              <td className="py-1 pr-2">
                {has}
                {expected && (
                  <span className="block text-muted-foreground">expected</span>
                )}
                {stepToCome && (
                  <span className="block text-muted-foreground">
                    {stepToCome}
                  </span>
                )}
              </td>
              <td className="py-1 pr-2">{takes}</td>
              <td className={cn("py-1", over && "text-destructive")}>
                {leaves}
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}
