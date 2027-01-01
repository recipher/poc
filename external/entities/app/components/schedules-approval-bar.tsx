import { TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import type { ReactNode } from "react";
import { Form } from "react-router";

import {
  ApproveSchedules,
  ChosenDrafts,
  type DraftToApprove,
} from "./approve-schedules";

export function SchedulesApprovalBar({
  chosen,
  payGroupName,
  refusal,
}: {
  chosen: readonly DraftToApprove[];
  payGroupName: string;
  /** Why the last approved or discarded were refused, for the dialog that asked. */
  refusal: ReactNode;
}) {
  const discarding = useSubmission({ intent: "discard" });
  const count = chosen.length;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ApproveSchedules
        chosen={chosen}
        payGroupName={payGroupName}
        refusal={refusal}
      />
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="outline" disabled={count === 0}>
            <TrashIcon aria-hidden className="size-4" />
            Discard {count}
          </Button>
        }
        verb="Discard"
        record={count === 1 ? "1 Draft" : `${count} Drafts`}
        text={
          <p>
            Any Live Schedules for their Pay periods stay. You can’t undo this,
            but you can generate them again.
          </p>
        }
        irreversible
        running={discarding.running}
        error={discarding.error ?? refusal}
        renderForm={({ children, ...props }) => (
          <Form method="post" {...props}>
            <ChosenDrafts
              intent="discard"
              payGroupName={payGroupName}
              chosen={chosen}
            />
            {children}
          </Form>
        )}
      />
    </div>
  );
}
