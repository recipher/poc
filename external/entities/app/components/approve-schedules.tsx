import { CheckIcon } from "@heroicons/react/16/solid";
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

export interface DraftToApprove {
  first: string;
  label: string;
  draft: { id: string; review: string; changes: string[] | undefined };
}

export function ApproveSchedules({
  chosen,
  payGroupName,
  action,
  trigger,
}: {
  chosen: readonly DraftToApprove[];
  payGroupName: string;
  action?: string;
  trigger?: string;
}) {
  const [open, setOpen] = useState(false);
  const { running: approving } = useSubmission({});
  const replacing = chosen.filter(({ draft }) => draft.changes);
  const summary = `Approve ${chosen.length}: ${chosen.length - replacing.length} new, ${replacing.length} replace Live`;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={chosen.length === 0 || approving}>
          <CheckIcon aria-hidden className="size-4" />
          {trigger ?? summary}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{summary}</DialogTitle>
          <DialogDescription>
            {replacing.length === 0
              ? "Each becomes Live, version 1."
              : "Each becomes Live. These replace their Live Schedules:"}
          </DialogDescription>
        </DialogHeader>
        {replacing.length > 0 && (
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto text-sm">
            {replacing.map(({ label, draft }) => (
              <li key={draft.id}>
                <span className="font-medium">
                  {label} {draft.review.toLowerCase()}
                </span>
                <ul className="text-muted-foreground">
                  {draft.changes!.map((change) => (
                    <li key={change}>{change}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <Form method="post" action={action} onSubmit={() => setOpen(false)}>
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
            <Button type="submit" name="intent" value="approve">
              Approve
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
