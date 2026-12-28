import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import type { FileRequest } from "../data/files.server";
import {
  type FileRequestAnswer,
  fileRequestRefusals,
  isComplete,
  type Wanted,
} from "../lib/file-requests";
import { FileRequestFields } from "./file-request-fields";

/** Corrects what the page's Open File request asks for, in a dialog. */
export function EditFileRequest({ fileRequest }: { fileRequest: FileRequest }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit file request</DialogTitle>
          <DialogDescription>
            Who you asked, and the legal entity it’s about, can’t change. To
            change those, cancel it and ask again.
          </DialogDescription>
        </DialogHeader>
        <EditForm fileRequest={fileRequest} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
  fileRequest: { title, kinds, dueOn },
  onDone,
}: {
  fileRequest: FileRequest;
  onDone: () => void;
}) {
  const fetcher = useFetcher<FileRequestAnswer>();
  const [wanted, setWanted] = useState<Wanted>({
    // Only a closed one's can be erased.
    title: title!,
    kinds,
    dueOn,
  });
  const saving = fetcher.state !== "idle";
  const answer = saving ? undefined : fetcher.data;
  const saved = answer !== undefined && !answer.failure;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);
  return (
    <form
      aria-label="Edit file request"
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isComplete(wanted) || saving) return;
        void fetcher.submit(JSON.stringify(wanted), {
          method: "post",
          encType: "application/json",
        });
      }}
    >
      <FileRequestFields wanted={wanted} onChange={setWanted} />
      <p role="status" className="text-sm text-destructive">
        {answer?.failure && fileRequestRefusals[answer.failure]}
      </p>
      <DialogFooter>
        <Button type="submit" disabled={!isComplete(wanted) || saving}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
