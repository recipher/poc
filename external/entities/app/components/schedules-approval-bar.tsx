import { TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { useSubmission } from "@poc/ui/react-router";
import { useState } from "react";
import { Form } from "react-router";

import { ApproveSchedules, type DraftToApprove } from "./approve-schedules";

export function SchedulesApprovalBar({
  chosen,
  payGroupName,
}: {
  chosen: readonly DraftToApprove[];
  payGroupName: string;
}) {
  const { running: approving } = useSubmission({});
  return (
    <div className="flex items-center gap-3">
      <ApproveSchedules chosen={chosen} payGroupName={payGroupName} />
      <DiscardButton
        chosen={chosen}
        payGroupName={payGroupName}
        busy={approving}
      />
    </div>
  );
}

function DiscardButton({
  chosen,
  payGroupName,
  busy,
}: {
  chosen: readonly { draft: { id: string } }[];
  payGroupName: string;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const count = chosen.length;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={count === 0 || busy}>
          <TrashIcon aria-hidden className="size-4" />
          Discard {count}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            Discard {count} {count === 1 ? "Draft" : "Drafts"}?
          </DialogTitle>
          <DialogDescription>
            Their periods keep any Live Schedules. Generate again to draft them
            anew.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="payGroupName" value={payGroupName} />
          {chosen.map(({ draft }) => (
            <input key={draft.id} type="hidden" name="draft" value={draft.id} />
          ))}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              name="intent"
              value="discard"
              variant="destructive"
            >
              Discard
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
