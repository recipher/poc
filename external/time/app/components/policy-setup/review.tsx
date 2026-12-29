import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

import { FormError } from "../policy-dialogs/dialog-parts";
import { LeaveYearsMovingNote } from "../policy-dialogs/leave-years-moving-note";
import type { LeaveYearsMoving } from "../../lib/use-leave-years-moving";
import type { SetupSwitching } from "../../lib/use-setup-switching";
import { SetupSwitchingNote } from "../policy-dialogs/counting-effects-note";
import type { Setting } from "./settings-of";
import { inText } from "../../lib/place-names";

export function Review({
  title,
  settings,
  reaches,
  moving,
  switching,
  typeName,
  parentName,
  refusal,
  there,
  notReached,
  children,
}: {
  title: string;
  settings: readonly Setting[];
  /** How many Workers it will be a layer of. */
  reaches: number;
  moving: LeaveYearsMoving;
  switching: SetupSwitching;
  typeName: (typeId: string) => string | undefined;
  parentName: string;
  refusal: string | undefined;
  /** Whether there's a Policy there, which sets nothing. */
  there: boolean;
  /** The Account Policies that keep a Type it sets from their Workers. */
  notReached: readonly unknown[];
  children?: ReactNode;
}) {
  const changes = settings.flatMap(({ part, name, here, unitNote }) =>
    here ? [{ part, name, is: here.is, ...here.inFull, unitNote }] : [],
  );

  return (
    <>
      <p className="text-sm">
        {there ? "Sets up" : "Adds"} the {title} Policy, under{" "}
        {inText(parentName)},{" "}
        {changes.length === 0
          ? "changing nothing: it inherits everything, as Add makes it."
          : "with:"}
      </p>
      <p className="text-sm">
        {`It reaches ${reaches === 1 ? "1 Worker" : `${reaches} Workers`} as soon as it’s ${there ? "saved" : "added"}${notReached.length > 0 ? ", but for the Types below that an Account’s own Policy sets" : ""}.`}
      </p>
      {changes.length > 0 && (
        <ul
          aria-label="Changes"
          className="flex flex-col divide-y rounded-md border"
        >
          {changes.map(({ part, name, is, now, was, unitNote }) => {
            const same = is === "same" || now === was;
            return (
              <li key={part} className="flex flex-col gap-0.5 px-3 py-2">
                <span className="text-sm font-medium">{name}</span>
                <span className="text-sm">{now}</span>
                <span
                  className={cn(
                    "text-xs text-muted-foreground",
                    !same && "line-through",
                  )}
                >
                  {same ? `The same as ${inText(parentName)}` : was}
                </span>
                {unitNote && (
                  <span className="text-xs text-muted-foreground">
                    {unitNote}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {children}
      <LeaveYearsMovingNote {...moving} />
      <SetupSwitchingNote {...switching} typeName={typeName} />
      <FormError>{refusal}</FormError>
    </>
  );
}
