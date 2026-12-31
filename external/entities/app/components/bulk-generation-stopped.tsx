import { Button } from "@poc/ui/components/button";
import { Form, Link, useNavigation } from "react-router";

import type { BulkGeneration } from "../data/bulk-generations.server";
import {
  bulkGenerationPageAt,
  useScheduleSearch,
} from "../lib/schedule-search";

/**
 * What a stopped Bulk generation left undone, which the User who started it
 * can have generated. `running` is the one of theirs that kept it from being.
 */
export function BulkGenerationStopped({
  bulkGeneration: { cycles, mine },
  running,
}: {
  bulkGeneration: BulkGeneration;
  running?: string;
}) {
  const search = useScheduleSearch();
  const submitting = useNavigation().state === "submitting";
  const left = cycles.total - cycles.done;
  return (
    <div className="flex flex-col items-start gap-3 text-sm">
      <p>
        It stopped with {left} {left === 1 ? "cycle" : "cycles"} left. The
        drafts it made are kept.
      </p>
      {running && (
        <p role="alert" className="font-medium text-destructive">
          You have another bulk generation running, and can generate the rest of
          this one once it ends.{" "}
          <Link
            to={bulkGenerationPageAt(running, search)}
            className="underline"
          >
            See how it’s doing
          </Link>
        </p>
      )}
      {mine && left > 0 && (
        <Form method="post" preventScrollReset>
          <input type="hidden" name="intent" value="generate-rest" />
          <Button type="submit" disabled={submitting}>
            Generate the rest
          </Button>
        </Form>
      )}
    </div>
  );
}
