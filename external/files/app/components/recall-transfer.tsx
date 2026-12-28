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
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";
import { useFetcher } from "react-router";

import {
  maxRecallNoteLength,
  type RecallAnswer,
  recallPath,
  type RecallReason,
  recallReasons,
  recallRefusals,
} from "../lib/recalling";
import type { TransferSide } from "../lib/transfers";

/**
 * Takes the Transfer `id` back as `side`, which sent it to `to`, for a
 * reason, with none chosen beforehand.
 */
export function RecallTransfer({
  id,
  side,
  to,
}: {
  id: string;
  side: TransferSide;
  to: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Recall
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recall this transfer?</DialogTitle>
          <DialogDescription>
            We delete its files and message at once, and you can’t undo it. If{" "}
            {to} could already see it, they’ll see that it was recalled, but not
            its title, file names or your reason. A copy already downloaded
            can’t be taken back.
          </DialogDescription>
        </DialogHeader>
        <RecallForm id={id} side={side} />
      </DialogContent>
    </Dialog>
  );
}

function RecallForm({ id, side }: { id: string; side: TransferSide }) {
  const field = useId();
  const fetcher = useFetcher<RecallAnswer>();
  const [reason, setReason] = useState<RecallReason>();
  const [note, setNote] = useState("");
  const recalling = fetcher.state !== "idle";
  const failure = recalling ? undefined : fetcher.data?.failure;
  return (
    <form
      aria-label="Recall this transfer"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason || recalling) return;
        void fetcher.submit(JSON.stringify({ side, reason, note }), {
          method: "post",
          action: recallPath(id),
          encType: "application/json",
        });
      }}
    >
      <fieldset disabled={recalling} className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">Why?</legend>
        {Object.entries(recallReasons).map(([value, label]) => (
          <label key={value} className="flex items-center gap-3">
            <input
              type="radio"
              name={`${field}-reason`}
              className="accent-primary"
              checked={reason === value}
              onChange={() => setReason(value as RecallReason)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <FormField
        name="note"
        id={`${field}-note`}
        label="Note (optional)"
        hint={
          side === "operations_team"
            ? "Only our side sees it."
            : "Only your side and our Administrators see it."
        }
      >
        {(control) => (
          <Textarea
            {...control}
            value={note}
            maxLength={maxRecallNoteLength}
            disabled={recalling}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </FormField>
      <p role="status" className="text-destructive">
        {failure && recallRefusals[failure]}
      </p>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancel</Button>
        </DialogClose>
        <Button
          type="submit"
          variant="destructive"
          disabled={!reason || recalling}
        >
          Recall transfer
        </Button>
      </DialogFooter>
    </form>
  );
}
