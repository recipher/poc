"use client";

import { Switch } from "@poc/ui/components/switch";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useRef, useState } from "react";

import { useConfirmed } from "../lib/confirmed";
import { useSetAdministrator } from "../lib/queries";
import {
  displayName,
  type Permissions,
  selfAdministratorRefusal,
  type UserDetails,
} from "../lib/users";
import { useSignedInId } from "./signed-in";

export function AdministratorSwitch({
  user,
  permissions,
}: {
  user: UserDetails;
  permissions: Permissions;
}) {
  const [open, setOpen] = useState(false);
  // Kept from when it opens: the switch turns before the dialog has closed.
  const [making, setMaking] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const yourself = useSignedInId() === user.id;
  const setting = useSetAdministrator(user);
  const { administrator, canManageAdministrators } = permissions;
  const name = displayName(user);

  const confirmed = useConfirmed(
    making
      ? `make ${name} an Administrator`
      : `remove ${name} as an Administrator`,
    () => setting.mutateAsync({ administrator: making }),
  );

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
            {selfAdministratorRefusal}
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
        ref={toggle}
        aria-label="Administrator"
        checked={administrator}
        disabled={yourself || !canManageAdministrators}
        onCheckedChange={(on) => {
          setMaking(on);
          setOpen(true);
        }}
      />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        opener={toggle}
        verb={making ? "Make" : "Remove"}
        record={`${name} ${making ? "an" : "as an"} Administrator`}
        text={
          making ? (
            <p>
              They’ll see and do everything: every Worker and Account, and every
              App, and they can make and remove Administrators. You can remove
              them again.
            </p>
          ) : (
            <p>
              From their next page, they see only what they own. You can make
              them an Administrator again.
            </p>
          )
        }
        {...confirmed}
      />
    </section>
  );
}
