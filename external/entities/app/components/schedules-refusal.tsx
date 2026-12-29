import { Button } from "@poc/ui/components/button";
import { Link, useFetcher, useLocation } from "react-router";

import {
  generateFormAt,
  keepScheduleSearch,
  schedulesPath,
} from "../lib/schedule-search";
import type { Refused } from "../lib/schedules/refusals";
import { offCycleTag, regularChip } from "../lib/schedules/timeline-entries";

/**
 * Why nothing was approved or discarded, with Reload, or, for Out of date
 * Drafts, Generate again for each affected Cycle, opening the form on its
 * range, and for each affected Off-cycle, generating it at once, each
 * named by its Cycle or Off-cycle should there be more than one, each of
 * the Pay group `payGroupId`.
 */
export function Refusal({
  payGroupId,
  refusal,
  generateAgain,
  generateOffCyclesAgain = [],
}: Refused & { payGroupId: string }) {
  const { pathname, search } = useLocation();
  const generating = useFetcher();
  const many = (generateAgain?.length ?? 0) + generateOffCyclesAgain.length > 1;
  return (
    <p
      role="alert"
      className="flex flex-wrap items-center gap-3 text-sm font-medium text-destructive"
    >
      {refusal}
      {generateAgain?.map(({ cycle, name, from, to }) => {
        return (
          <Button
            key={cycle ?? regularChip}
            size="xs"
            variant="outline"
            asChild
          >
            <Link
              to={generateFormAt(keepScheduleSearch(search), {
                payGroupId,
                cycle,
                from,
                to,
              })}
            >
              {many ? `Generate again: ${name}` : "Generate again"}
            </Link>
          </Button>
        );
      })}
      {generateOffCyclesAgain.map(({ id, name }) => (
        <Button
          key={id}
          size="xs"
          variant="outline"
          disabled={generating.state !== "idle"}
          onClick={() =>
            void generating.submit(
              { intent: "generate", offCycleId: id, name },
              {
                method: "post",
                action: `${schedulesPath}/${payGroupId}/off-cycle${keepScheduleSearch(search)}`,
              },
            )
          }
        >
          {many ? `Generate again: ${offCycleTag} ${name}` : "Generate again"}
        </Button>
      ))}
      {!generateAgain && (
        <Button size="xs" variant="outline" asChild>
          <Link to={{ pathname, search }} replace>
            Reload
          </Link>
        </Button>
      )}
    </p>
  );
}
