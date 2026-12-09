"use client";

import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useState } from "react";

import { useRemoveAdministratorEmail } from "../lib/queries";

/**
 * Remove, for an Administrator's email with no User yet in the
 * Administrators view, guarded as the Administrator switch is: it asks to
 * confirm in a dialog, which stays open while Access removes it and closes
 * once it's gone, and a toast says how it went. Disabled without
 * `can_manage_administrators`; the API refuses it then too, and refuses
 * your own email.
 */
export function RemoveAdministratorEmail({
  email,
  canManage,
}: {
  email: string;
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false);
  const removing = useRemoveAdministratorEmail(email);

  function onOpenChange(next: boolean) {
    if (!next && removing.isPending) return;
    if (next) removing.reset();
    setOpen(next);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Remove ${email}`}
        disabled={!canManage}
        title={
          canManage
            ? undefined
            : "Only those who can manage Administrators can remove one."
        }
        onClick={() => onOpenChange(true)}
      >
        Remove
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Remove {email} as an Administrator?</DialogTitle>
            <DialogDescription>
              No User has this email yet. Once removed, whoever signs up with it
              sees only what they Own.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                disabled={removing.isPending}
              >
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={removing.isPending}
              onClick={() =>
                removing.mutate(undefined, { onSuccess: () => setOpen(false) })
              }
            >
              {removing.isPending ? "Removing…" : "Remove"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
