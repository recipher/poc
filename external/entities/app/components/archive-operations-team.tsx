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

import {
  coveredBy,
  legalEntityCount,
  type TeamKind,
} from "../lib/operations-teams";
import { DisabledArchiveButton } from "./disabled-archive-button";

/**
 * An Operations team's Archive button, as a Payroll provider's. It asks to
 * confirm in a dialog, then posts `intent=archive` and the
 * `operationsTeamName` to the page's own action, closing the dialog, so a
 * failure's toast shows on the page. While the team operates any of
 * `legalEntities` Legal Entities it's disabled, saying how many in a
 * tooltip: a team that operates one can't be Archived.
 */
export function ArchiveOperationsTeam({
  name,
  kind,
  legalEntities,
}: {
  name: string;
  kind: TeamKind;
  legalEntities: number;
}) {
  const [open, setOpen] = useState(false);
  const covered = coveredBy(kind);
  if (legalEntities > 0) {
    return (
      <DisabledArchiveButton
        why={`It operates ${legalEntityCount(legalEntities)}`}
      />
    );
  }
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
            {kind === "payroll" && "No legal entity can newly choose it. "}
            {covered && `It covers no ${covered} until it’s restored. `}
            Its members stay, but nobody can be added. You can restore it from
            Show archived.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="operationsTeamName" value={name} />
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
