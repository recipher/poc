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
import { Switch } from "@poc/ui/components/switch";
import { useState } from "react";

import { useSetAdministrator } from "../lib/queries";
import {
  displayName,
  type Permissions,
  selfAdministratorRefusal,
  type UserDetails,
} from "../lib/users";
import { useSignedInId } from "./signed-in";

/** Typographic apostrophes, as the page's own copy has them. */
const typographic = (text: string) => text.replaceAll("'", "’");

/**
 * The Permissions tab's Administrator switch. Either way it asks to confirm
 * in a dialog, which stays open while Access writes the change, and closes
 * once it's made; a toast says how it went. It's disabled on your own page,
 * saying why (the API refuses it too), and for an Administrator without
 * `can_manage_administrators`.
 */
export function AdministratorSwitch({
  user,
  permissions,
}: {
  user: UserDetails;
  permissions: Permissions;
}) {
  const [open, setOpen] = useState(false);
  const yourself = useSignedInId() === user.id;
  const setting = useSetAdministrator(user);
  const { administrator, canManageAdministrators } = permissions;
  const name = displayName(user);

  function onOpenChange(next: boolean) {
    if (!next && setting.isPending) return;
    if (next) setting.reset();
    setOpen(next);
  }

  return (
    <section
      aria-labelledby="administrator-heading"
      className="flex items-start justify-between gap-6 rounded-md border p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id="administrator-heading" className="font-medium">
          Administrator
        </h3>
        <p className="text-sm text-muted-foreground">
          Sees and does everything, in every App, and makes and removes
          Administrators.
        </p>
        {yourself ? (
          <p className="text-sm text-muted-foreground">
            {typographic(selfAdministratorRefusal)}
          </p>
        ) : (
          !canManageAdministrators && (
            <p className="text-sm text-muted-foreground">
              Only those who can manage Administrators can change this.
            </p>
          )
        )}
      </div>
      <Switch
        aria-label="Administrator"
        checked={administrator}
        disabled={yourself || !canManageAdministrators}
        onCheckedChange={() => onOpenChange(true)}
      />
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            {administrator ? (
              <>
                <DialogTitle>Remove {name} as an Administrator?</DialogTitle>
                <DialogDescription>
                  From their next page, they see only what they Own.
                </DialogDescription>
              </>
            ) : (
              <>
                <DialogTitle>Make {name} an Administrator?</DialogTitle>
                <DialogDescription>
                  They’ll see and do everything: every Worker and Account, and
                  every App, and they can make and remove Administrators.
                </DialogDescription>
              </>
            )}
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                disabled={setting.isPending}
              >
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant={administrator ? "destructive" : "default"}
              disabled={setting.isPending}
              onClick={() =>
                setting.mutate(
                  { administrator: !administrator },
                  { onSuccess: () => setOpen(false) },
                )
              }
            >
              {administrator
                ? setting.isPending
                  ? "Removing…"
                  : "Remove"
                : setting.isPending
                  ? "Making…"
                  : "Make Administrator"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
