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
import { type ReactNode, useId, useState } from "react";
import { useFetcher } from "react-router";

import { DownloadTimeline } from "./download-timeline";
import {
  type EraseAnswer,
  eraseFileRequestTitlePath,
  eraseRefusals,
  eraseTransferPath,
  maxEraseReasonLength,
} from "../lib/erasing";

/** Erases the Transfer `id` for good, once an Administrator says why. */
export function EraseTransfer({
  id,
  answers,
  misdelivery,
}: {
  id: string;
  /** Whether it answers a File request, whose title is erased apart. */
  answers: boolean;
  /** Whether it's a Misdelivery, whose report may need what goes. */
  misdelivery: boolean;
}) {
  return (
    <Erase
      label="Erase"
      title="Erase this transfer?"
      to={eraseTransferPath(id)}
    >
      <p>
        Its files, message, title and file names go for good, from its history
        too. Both sides will see that it was erased. Who sent and downloaded
        what kinds of file, and when, stays. A copy already downloaded can’t be
        taken back.
      </p>
      {misdelivery ? (
        <>
          <p>
            <strong>This is a misdelivery.</strong> A report of the breach may
            need its title, file names and what anyone wrote, so download its
            timeline first.
          </p>
          <div>
            <DownloadTimeline id={id} />
          </div>
        </>
      ) : (
        <p>
          <strong>Did it go to the wrong person?</strong> A report of the breach
          may need its title and file names. Have it recalled or marked as a
          misdelivery first, which stops downloads straight away, then download
          its timeline.
        </p>
      )}
      {answers && (
        <p>
          It answers a file request, whose title stays. Erase that from the
          request’s own page once it’s closed.
        </p>
      )}
    </Erase>
  );
}

/** Erases the title of the closed File request `id`, as `EraseTransfer`. */
export function EraseFileRequestTitle({ id }: { id: string }) {
  return (
    <Erase
      label="Erase title"
      title="Erase this file request’s title?"
      to={eraseFileRequestTitlePath(id)}
    >
      <p>
        Its title, and any it had before, go for good, from its history too.
        Everything else about it stays.
      </p>
      <p>
        What was sent in answer keeps its own title and files. Erase each of
        those from its own page.
      </p>
    </Erase>
  );
}

/** A dialog that says what will go, asks why, and posts that `to` Files. */
function Erase({
  label,
  title,
  to,
  children,
}: {
  label: string;
  title: string;
  to: string;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-col gap-2">{children}</div>
          </DialogDescription>
        </DialogHeader>
        <EraseForm label={title.replace("?", "")} to={to} />
      </DialogContent>
    </Dialog>
  );
}

function EraseForm({ label, to }: { label: string; to: string }) {
  const field = useId();
  const fetcher = useFetcher<EraseAnswer>();
  const [reason, setReason] = useState("");
  const erasing = fetcher.state !== "idle";
  const failure = erasing ? undefined : fetcher.data?.failure;
  return (
    <form
      aria-label={label}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason.trim() || erasing) return;
        void fetcher.submit(JSON.stringify({ reason }), {
          method: "post",
          action: to,
          encType: "application/json",
        });
      }}
    >
      <FormField
        name="reason"
        id={`${field}-reason`}
        label="Reason"
        hint="Only our staff see it, for as long as the record is kept. Leave out personal details, such as someone’s name."
      >
        {(control) => (
          <Textarea
            {...control}
            required
            value={reason}
            maxLength={maxEraseReasonLength}
            disabled={erasing}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </FormField>
      <p role="status" className="text-destructive">
        {failure && eraseRefusals[failure]}
      </p>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancel</Button>
        </DialogClose>
        <Button
          type="submit"
          variant="destructive"
          disabled={!reason.trim() || erasing}
        >
          Erase for good
        </Button>
      </DialogFooter>
    </form>
  );
}
