import { Button } from "@poc/ui/components/button";
import { useSubmission } from "@poc/ui/react-router";
import { Form } from "react-router";

import type { BulkGeneration } from "../data/bulk-generations.server";
import { BulkGenerationRunning } from "./bulk-generation-running";

/**
 * What a stopped Bulk generation left undone, which the User who started it
 * can have generated. `runningId` is the one of theirs that kept it from being.
 */
export function BulkGenerationStopped({
  bulkGeneration: { cycles, mine },
  runningId,
}: {
  bulkGeneration: BulkGeneration;
  runningId?: string;
}) {
  const { running: submitting } = useSubmission({});
  const left = cycles.total - cycles.done;
  return (
    <div className="flex flex-col items-start gap-3 text-sm">
      <p>
        It stopped with {left} {left === 1 ? "Cycle" : "Cycles"} left. The
        Drafts it made are kept.
      </p>
      {runningId && (
        <BulkGenerationRunning bulkGenerationId={runningId}>
          You have another Bulk generation running, and can generate the rest of
          this one once it ends.
        </BulkGenerationRunning>
      )}
      {mine && left > 0 && (
        <Form method="post" preventScrollReset>
          <input type="hidden" name="intent" value="generate-rest" />
          <input
            type="hidden"
            name="generatingFor"
            value="the rest of the Schedules"
          />
          <Button type="submit" disabled={submitting}>
            Generate the rest
          </Button>
        </Form>
      )}
    </div>
  );
}
