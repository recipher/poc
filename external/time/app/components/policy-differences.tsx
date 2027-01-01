import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import { Fragment } from "react";

import type {
  DifferenceKind,
  PolicyDifference,
} from "../lib/policy-differences";
import { DifferenceTag } from "./case-marks";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";

const cell = "border-b border-l px-2 py-2 sm:px-3";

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
      <PlainCell className={cn(cell, "bg-primary/5 font-medium")}>
        {own ?? <span aria-hidden>–</span>}
      </PlainCell>
      <PlainCell
        className={cn(
          cell,
          kind === "added" ? "text-muted-foreground" : "text-warning-text",
        )}
      >
        {other ?? <span aria-hidden>–</span>}
      </PlainCell>
    </>
  );
}

export function PolicyDifferences({
  label,
  own,
  other,
  differences,
}: {
  label: string;
  own: string;
  other: string;
  differences: readonly PolicyDifference[];
}) {
  return (
    <div className="isolate">
      <Table
        aria-label={label}
        className="max-w-4xl border-separate border-spacing-0 wrap-anywhere"
      >
        <TableHeader>
          <PlainRow>
            <PlainHead
              scope="col"
              className="w-24 min-w-24 sm:w-56 sm:min-w-32"
            >
              <span className="sr-only">Setting</span>
            </PlainHead>
            {[own, other].map((name, index) => (
              <PlainHead
                key={index}
                scope="col"
                className={cn(
                  "min-w-28 border-b border-l px-2 py-2 sm:min-w-40 sm:px-3",
                  index === 0 && "bg-primary/5",
                )}
              >
                {name}
              </PlainHead>
            ))}
          </PlainRow>
        </TableHeader>
        <TableBody>
          {differences.map((difference) => {
            const ofType = "parts" in difference;
            const { what, kind } = difference;
            return (
              <Fragment key={ofType ? difference.typeId : what}>
                <PlainRow>
                  <PlainHead scope="row" className="border-b py-2 pr-3">
                    {what}
                    <DifferenceTag kind={kind} />
                  </PlainHead>
                  {ofType ? (
                    <Sides
                      kind={kind}
                      own={kind === "leftOut" ? difference.absent : undefined}
                      other={kind === "added" ? difference.absent : undefined}
                    />
                  ) : (
                    <Sides {...difference} />
                  )}
                </PlainRow>
                {ofType &&
                  difference.parts.map((part, index) => (
                    <PlainRow key={index} className="text-xs">
                      <PlainHead
                        scope="row"
                        className="border-b py-2 pr-3 pl-4 font-normal"
                      >
                        {/* Several of one part, as Cases are, are named once. */}
                        <span
                          className={
                            difference.parts[index - 1]?.part === part.part
                              ? "sr-only"
                              : undefined
                          }
                        >
                          {part.part}
                        </span>
                        {/* A Type one side hasn't says so once, not on every part. */}
                        {kind === "different" && part.kind !== "different" && (
                          <DifferenceTag kind={part.kind} />
                        )}
                      </PlainHead>
                      <Sides {...part} />
                    </PlainRow>
                  ))}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
