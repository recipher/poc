import { Fragment } from "react";

import type { Party } from "../lib/parties";

/** A Milestone's Parties by name, inline, the Account's standing out. */
export function Parties({ parties }: { parties: Party[] | null }) {
  return parties?.map(({ kind, name }, index) => (
    <Fragment key={kind}>
      {index > 0 && <span className="text-muted-foreground">, </span>}
      <span
        className={
          kind === "account" ? "text-foreground" : "text-muted-foreground"
        }
      >
        {name}
      </span>
    </Fragment>
  ));
}
