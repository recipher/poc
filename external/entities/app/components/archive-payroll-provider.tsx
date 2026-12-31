import { ArchiveBoxIcon } from "@heroicons/react/16/solid";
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
import { useState } from "react";
import { Form } from "react-router";

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export function ArchivePayrollProvider({
  name,
  members,
  legalEntities,
}: {
  name: string;
  members: number;
  legalEntities: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArchiveBoxIcon aria-hidden className="size-4" />
          Archive
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Archive {name}?</DialogTitle>
          <DialogDescription>
            {members === 0
              ? "It has no members. "
              : `Its ${counted(members, "member loses their", "members lose their")} access at once. `}
            {legalEntities === 0
              ? "No legal entity uses it. "
              : `${counted(legalEntities, "legal entity still uses", "legal entities still use")} it: it stays on them and their pay groups. `}
            It can’t be newly chosen. You can restore it from Show Archived,
            which brings back memberships that haven’t ended.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="payrollProviderName" value={name} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" name="intent" value="archive">
              Archive
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
