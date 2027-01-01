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

function ArchiveDialog({
  defaultOpen,
  showCloseButton,
}: {
  defaultOpen: boolean;
  showCloseButton?: boolean;
}) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Archive</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={showCloseButton}>
        <DialogHeader>
          <DialogTitle>Archive Kenji Tanaka?</DialogTitle>
          <DialogDescription>
            Kenji joined on 3 March 2025. You can restore him later.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button>Archive</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Closed() {
  return <ArchiveDialog defaultOpen={false} />;
}

export function Open() {
  return <ArchiveDialog defaultOpen />;
}

export function WithoutCloseButton() {
  return <ArchiveDialog defaultOpen showCloseButton={false} />;
}
