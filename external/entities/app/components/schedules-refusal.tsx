import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { DialogClose } from "@poc/ui/components/dialog";
import type { ReactElement } from "react";
import { Link, type useFetcher, useLocation } from "react-router";

import {
  generateFormAt,
  keepScheduleSearch,
  schedulesPath,
} from "../lib/schedule-search";
import type { Refused } from "../lib/schedules/refusals";
import { offCycleTag, regularChip } from "../lib/schedules/timeline-entries";

interface Refusing {
  payGroupId: string;
  refused: Refused;
  /** Generates an Off-cycle again. It outlives the dialog, which closes first. */
  generating: Pick<ReturnType<typeof useFetcher>, "state" | "submit">;
}

/**
 * Why Schedules weren't approved or discarded, on their page: only for those
 * approved from another tab, whose dialog went with it. The rest stay in the
 * dialog that asked (`RefusalInDialog`).
 */
export const Refusal = (refusing: Refusing) => (
  <Alert tone="critical">
    <AlertTitle>{refusing.refused.refusal}</AlertTitle>
    <div className="col-start-2 mt-2 flex flex-wrap gap-2">
      <Remedies {...refusing} closing={(button) => button} />
    </div>
  </Alert>
);

/** The same as a `ConfirmDialog`'s `error`, with the same buttons. */
export const RefusalInDialog = (refusing: Refusing) => (
  <>
    {refusing.refused.refusal}
    <span className="mt-2 flex flex-wrap gap-2 text-foreground">
      <Remedies
        {...refusing}
        closing={(button) => <DialogClose asChild>{button}</DialogClose>}
      />
    </span>
  </>
);

/** What puts it right, each `closing` a dialog that would hide what it does. */
function Remedies({
  payGroupId,
  refused: { generateAgain, generateOffCyclesAgain = [] },
  generating,
  closing,
}: Refusing & { closing: (button: ReactElement) => ReactElement }) {
  const { pathname, search } = useLocation();
  const many = (generateAgain?.length ?? 0) + generateOffCyclesAgain.length > 1;
  return (
    <>
      {generateAgain?.map(({ cycle, name, from, to }) => (
        <Button key={cycle ?? regularChip} size="xs" variant="outline" asChild>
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
      ))}
      {generateOffCyclesAgain.map(({ id, name }) => (
        <span key={id} className="contents">
          {closing(
            <Button
              type="button"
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
              {many
                ? `Generate again: ${offCycleTag} ${name}`
                : "Generate again"}
            </Button>,
          )}
        </span>
      ))}
      {!generateAgain &&
        closing(
          <Button size="xs" variant="outline" asChild>
            <Link to={{ pathname, search }} replace>
              Reload
            </Link>
          </Button>,
        )}
    </>
  );
}
