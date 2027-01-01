"use client";

import { CouldntLoad } from "@poc/ui/patterns/empty-state";
import type { UseQueryResult } from "@tanstack/react-query";

import { refusalIn } from "../lib/couldnt";
import { FocusKept } from "./focus-kept";

/** In place of what `query` couldn't load: why Access refused it, or a retry. */
export function LoadFailed({
  query: { error, isFetching, refetch },
  what,
  part,
}: {
  query: Pick<UseQueryResult, "error" | "isFetching" | "refetch">;
  what: string;
  part?: boolean;
}) {
  const refusal = refusalIn(error);
  if (refusal) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {refusal}
      </p>
    );
  }
  return (
    <FocusKept>
      <CouldntLoad
        noun={{ many: what }}
        part={part}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    </FocusKept>
  );
}
