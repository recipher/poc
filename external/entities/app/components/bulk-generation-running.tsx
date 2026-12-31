import type { ReactNode } from "react";
import { Link } from "react-router";

import {
  bulkGenerationPageAt,
  useScheduleSearch,
} from "../lib/schedule-search";

/** Refuses with `children`, and a link to the Bulk generation in the way. */
export function BulkGenerationRunning({
  bulkGenerationId,
  children,
}: {
  bulkGenerationId: string;
  children: ReactNode;
}) {
  const search = useScheduleSearch();
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}{" "}
      <Link
        to={bulkGenerationPageAt(bulkGenerationId, search)}
        className="underline"
      >
        See how it’s doing
      </Link>
    </p>
  );
}
