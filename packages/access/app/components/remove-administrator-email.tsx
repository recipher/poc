"use client";

import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";

import { useConfirmed } from "../lib/confirmed";
import { useRemoveAdministratorEmail } from "../lib/queries";

export function RemoveAdministratorEmail({
  email,
  canManage,
}: {
  email: string;
  canManage: boolean;
}) {
  const removing = useRemoveAdministratorEmail(email);
  const confirmed = useConfirmed(`remove ${email} as an Administrator`, () =>
    removing.mutateAsync(),
  );

  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={`Remove ${email}`}
          disabled={!canManage}
          title={
            canManage
              ? undefined
              : "Only those who can manage Administrators can remove one."
          }
        >
          Remove
        </Button>
      }
      verb="Remove"
      record={`${email} as an Administrator`}
      text={
        <p>
          No User has this email yet. Once removed, whoever signs up with it
          sees only what they own. To undo this, invite them, then make them an
          Administrator.
        </p>
      }
      {...confirmed}
    />
  );
}
