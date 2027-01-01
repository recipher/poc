import { Button } from "@poc/ui/components/button";

import { type WhatFor, whatForHeading } from "../lib/occasions";
import type { HistoryLine } from "../lib/time-off-history";
import { Said } from "./said";

export interface OpenedWhatFor extends WhatFor {
  id: string;
  version: number;
  history: HistoryLine[];
}

export function WhatForDetail({
  occasion,
  onChange,
}: {
  occasion: OpenedWhatFor;
  onChange?: (() => void) | undefined;
}) {
  return (
    <section aria-label="What it’s for" className="flex flex-col gap-1">
      <p className="flex flex-wrap items-center gap-2">
        {whatForHeading(occasion)}
        {onChange && (
          <Button size="sm" variant="ghost" onClick={onChange}>
            Change what it’s for
          </Button>
        )}
      </p>
      <ol className="flex flex-col gap-1 border-l pl-3 text-xs text-muted-foreground">
        {occasion.history.map((line) => (
          <li key={line.id}>
            <Said words={line.words} />
          </li>
        ))}
      </ol>
    </section>
  );
}
