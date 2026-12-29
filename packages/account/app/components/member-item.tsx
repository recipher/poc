import { EllipsisVerticalIcon, XMarkIcon } from "@heroicons/react/16/solid";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { Label } from "@poc/ui/components/label";
import { Switch } from "@poc/ui/components/switch";
import { useId, useState } from "react";
import { Form, useFetcher } from "react-router";

import { accountRoles, type AccountRole } from "../../db/values.ts";
import { accountRoleLabels } from "../lib/account-checks";
import { invalidIn } from "../lib/submission-toast";
import { type MemberFormErrors, RoleBadges } from "./member-forms";

export function MemberItem({
  name,
  email,
  roles,
  mayManage,
  changing,
  onChangingChange,
}: {
  name: string;
  email: string;
  roles: readonly AccountRole[];
  mayManage: boolean;
  changing: boolean;
  onChangingChange: (changing: boolean) => void;
}) {
  const [removing, setRemoving] = useState(false);
  const rolesId = useId();

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-2">
        {mayManage && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${email}`}
              >
                <EllipsisVerticalIcon aria-hidden className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto">
              <DropdownMenuItem
                aria-controls={changing ? rolesId : undefined}
                onSelect={() => onChangingChange(true)}
              >
                Change roles
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setRemoving(true)}
              >
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium break-all">{email}</span>
          <RoleBadges roles={roles} />
        </div>
      </div>
      {mayManage && changing && (
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Stop changing ${email}’s roles`}
            onClick={() => onChangingChange(false)}
          >
            <XMarkIcon aria-hidden className="size-4" />
          </Button>
          <RoleSwitches id={rolesId} name={name} email={email} roles={roles} />
        </div>
      )}
      {mayManage && (
        <RemoveMember
          name={name}
          email={email}
          open={removing}
          onOpenChange={setRemoving}
        />
      )}
    </li>
  );
}

function RoleSwitches({
  id,
  name,
  email,
  roles,
}: {
  id: string;
  name: string;
  email: string;
  roles: readonly AccountRole[];
}) {
  const fetcher = useFetcher<MemberFormErrors>();
  const saving = fetcher.formData?.getAll("roles") as AccountRole[] | undefined;
  const shown = saving ?? roles;
  const refused = invalidIn(fetcher.data)?.errors.email;

  function flip(role: AccountRole, on: boolean) {
    const next = accountRoles.filter((each) =>
      each === role ? on : shown.includes(each),
    );
    const form = new FormData();
    form.set("intent", "roles");
    form.set("name", name);
    form.set("email", email);
    for (const each of next) form.append("roles", each);
    void fetcher.submit(form, { method: "post" });
  }

  return (
    <div
      id={id}
      role="group"
      aria-label={`${email}’s roles`}
      className="flex flex-wrap gap-x-4 gap-y-2"
    >
      {accountRoles.map((role) => {
        const switchId = `${id}-${role}`;
        const on = shown.includes(role);
        return (
          <div key={role} className="flex items-center gap-2">
            <Switch
              id={switchId}
              checked={on}
              disabled={on && shown.length === 1}
              onCheckedChange={(checked) => flip(role, checked)}
            />
            <Label htmlFor={switchId} className="font-normal">
              {accountRoleLabels[role]}
            </Label>
          </div>
        );
      })}
      {refused && (
        <p
          role="alert"
          className="basis-full text-xs font-medium text-destructive"
        >
          {refused}
        </p>
      )}
    </div>
  );
}

function RemoveMember({
  name,
  email,
  open,
  onOpenChange,
}: {
  name: string;
  email: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Remove {email}?</DialogTitle>
          <DialogDescription>
            They lose their roles on {name}. You can add them again.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => onOpenChange(false)}>
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="email" value={email} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              name="intent"
              value="remove"
              variant="destructive"
            >
              Remove
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
