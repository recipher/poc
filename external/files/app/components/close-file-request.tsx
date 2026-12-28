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
import { useFetcher } from "react-router";

import {
  type FileRequestAnswer,
  fileRequestRefusals,
} from "../lib/file-requests";

const ways = {
  completed: {
    label: "Complete",
    title: "Complete this file request?",
    variant: "default",
  },
  cancelled: {
    label: "Cancel request",
    title: "Cancel this file request?",
    variant: "ghost",
  },
} as const;

/**
 * Completes or cancels the page's Open File request, once the User confirms,
 * as neither can be undone.
 */
export function CloseFileRequest({ as }: { as: keyof typeof ways }) {
  const fetcher = useFetcher<FileRequestAnswer>();
  const { label, title, variant } = ways[as];
  const closing = fetcher.state !== "idle";
  const failure = closing ? undefined : fetcher.data?.failure;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant={variant}>
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            They can’t answer it after this, and it can’t be opened again. What
            they’ve sent stays.
          </DialogDescription>
        </DialogHeader>
        <p role="status" className="text-sm text-destructive">
          {failure && fileRequestRefusals[failure]}
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Keep it open</Button>
          </DialogClose>
          <Button
            disabled={closing}
            onClick={() =>
              void fetcher.submit(JSON.stringify({ closeAs: as }), {
                method: "post",
                encType: "application/json",
              })
            }
          >
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
