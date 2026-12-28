import { cn } from "@poc/ui/lib/utils";
import { Fragment } from "react";

import type {
  DifferenceKind,
  PolicyDifference,
} from "../lib/policy-differences";
import { DifferenceTag } from "./case-marks";

const cell = "border-b border-l px-3 py-2 align-top";

/** The two sides of a difference, a cell each: a dash where one has nothing to say. */
function Sides({
  kind,
  own,
  other,
}: {
  kind: DifferenceKind;
  own?: string | undefined;
  other?: string | undefined;
}) {
  return (
    <>
      <td className={cn(cell, "bg-primary/5 font-medium")}>
        {own ?? <span aria-hidden>–</span>}
      </td>
      <td
        className={cn(
          cell,
          kind === "added"
            ? "text-muted-foreground"
            : "text-amber-700 dark:text-amber-400",
        )}
      >
        {other ?? <span aria-hidden>–</span>}
      </td>
    </>
  );
}

/**
 * How one Policy differs from another, as `policyDifferences` has it: a row
 * for each of its own settings and each Type that differs, tagged as the
 * grid tags them, both sides beside each other, and under a Type a row for
 * each part. There's nothing in it to change.
 */
export function PolicyDifferences({
  label,
  own,
  other,
  differences,
}: {
  /** The table's name. */
  label: string;
  /** Each side's name, heading its column. */
  own: string;
  other: string;
  differences: readonly PolicyDifference[];
}) {
  return (
    <div className="isolate overflow-x-auto">
      <table
        aria-label={label}
        className="w-full max-w-4xl border-separate border-spacing-0 text-sm"
      >
        <thead>
          <tr>
            <th className="w-32 min-w-32 sm:w-56">
              <span className="sr-only">Setting</span>
            </th>
            {[own, other].map((name, index) => (
              <th
                key={index}
                scope="col"
                className={cn(
                  "min-w-40 border-b border-l px-3 py-2 text-left font-medium",
                  index === 0 && "bg-primary/5",
                )}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {differences.map((difference) => {
            const ofType = "parts" in difference;
            const { what, kind } = difference;
            return (
              <Fragment key={ofType ? difference.typeId : what}>
                <tr>
                  <th
                    scope="row"
                    className="border-b py-2 pr-3 text-left align-top font-medium"
                  >
                    {what}
                    <DifferenceTag kind={kind} />
                  </th>
                  {ofType ? (
                    <Sides
                      kind={kind}
                      own={kind === "leftOut" ? difference.absent : undefined}
                      other={kind === "added" ? difference.absent : undefined}
                    />
                  ) : (
                    <Sides {...difference} />
                  )}
                </tr>
                {ofType &&
                  difference.parts.map((part, index) => (
                    <tr key={index} className="text-xs">
                      <th
                        scope="row"
                        className="border-b py-2 pr-3 pl-4 text-left align-top font-normal"
                      >
                        {part.part}
                        {/* A Type one side hasn't says so once, not on every part. */}
                        {kind === "different" && part.kind !== "different" && (
                          <DifferenceTag kind={part.kind} />
                        )}
                      </th>
                      <Sides {...part} />
                    </tr>
                  ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
