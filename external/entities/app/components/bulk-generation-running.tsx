import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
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
    <Alert tone="critical">
      <AlertTitle>{children}</AlertTitle>
      <AlertDescription>
        <Link to={bulkGenerationPageAt(bulkGenerationId, search)}>
          See how it’s doing
        </Link>
      </AlertDescription>
    </Alert>
  );
}
