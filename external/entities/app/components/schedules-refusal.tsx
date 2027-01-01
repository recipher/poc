import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { Link, useFetcher, useLocation } from "react-router";

import {
  generateFormAt,
  keepScheduleSearch,
  schedulesPath,
} from "../lib/schedule-search";
import type { Refused } from "../lib/schedules/refusals";
import { offCycleTag, regularChip } from "../lib/schedules/timeline-entries";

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
    <Alert tone="critical">
      <AlertTitle>{refusal}</AlertTitle>
      {/* Not a description, which would underline a button that's a link. */}
      <div className="col-start-2 mt-2 flex flex-wrap gap-2">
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
      </div>
    </Alert>
  );
}
