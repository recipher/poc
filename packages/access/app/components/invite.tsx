"use client";

import { UserPlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { api } from "../lib/api";
import { usersKey, usersPath } from "../lib/queries";
import type { Invitation, InviteRequest, UserDetails } from "../lib/users";

/**
 * Inviting someone, from the list's header: a dialog asking for an email
 * and a name. Access creates the User with a password nobody is shown, and
 * gives back a link for them to set their own, which the Administrator
 * copies and sends themselves, since the tenant may send no email. Done
 * hands the new User to `onInvited`, to select them.
 */
export function Invite({
  onInvited,
}: {
  onInvited: (user: UserDetails) => void;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const invite = useMutation({
    mutationFn: (request: InviteRequest) =>
      api<Invitation>(usersPath, { method: "POST", body: request }),
    // The new User belongs in the list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
  });
  const invited = invite.data;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Each opening starts a fresh invite.
        if (!next) invite.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Invite a User"
          title="Invite a User"
        >
          <UserPlusIcon aria-hidden className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite a User</DialogTitle>
          <DialogDescription>
            {invited
              ? "Send them this link to set their password. It works for five days."
              : "Access creates their account, and gives you a link to send them, where they set their password."}
          </DialogDescription>
        </DialogHeader>
        {invited ? (
          <Invited
            invitation={invited}
            onDone={() => {
              setOpen(false);
              invite.reset();
              onInvited(invited.user);
            }}
          />
        ) : (
          <InviteForm
            pending={invite.isPending}
            error={invite.error?.message}
            onInvite={(request) => invite.mutate(request)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({
  pending,
  error,
  onInvite,
}: {
  pending: boolean;
  error: string | undefined;
  onInvite: (request: InviteRequest) => void;
}) {
  const id = useId();
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        onInvite({
          email: String(form.get("email")),
          name: String(form.get("name")),
        });
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}-email`}>Email</Label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="off"
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input id={`${id}-name`} name="name" autoComplete="off" required />
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Inviting…" : "Invite"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Invited({
  invitation,
  onDone,
}: {
  invitation: Invitation;
  onDone: () => void;
}) {
  const id = useId();
  const [copied, setCopied] = useState<"copied" | "failed">();
  return (
    <div className="grid gap-4">
      <p>
        Invited {invitation.user.name} ({invitation.user.email}).
      </p>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-link`}>Invite link</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-link`}
            readOnly
            value={invitation.link}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invitation.link);
                setCopied("copied");
              } catch {
                // A frame may not be allowed the clipboard.
                setCopied("failed");
              }
            }}
          >
            Copy link
          </Button>
        </div>
        <p role="status" className="text-sm text-muted-foreground">
          {copied === "copied"
            ? "Copied."
            : copied === "failed"
              ? "Couldn’t copy: select the link and copy it yourself."
              : ""}
        </p>
      </div>
      <DialogFooter>
        <Button onClick={onDone}>Done</Button>
      </DialogFooter>
    </div>
  );
}
