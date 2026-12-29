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
  coveredNoun,
  legalEntityCount,
  operatesLegalEntities,
  type TeamKind,
} from "../lib/operations-teams";
import { DisabledArchiveButton } from "./disabled-archive-button";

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
  const covered = coveredNoun(kind);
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
            {operatesLegalEntities(kind) &&
              "No legal entity can newly choose it. "}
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
