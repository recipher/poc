"use client";

import { LockOpenIcon, NoSymbolIcon } from "@heroicons/react/16/solid";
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

import {
  useBlockedUsersConnections,
  useEndConnections,
  useSetBlocked,
} from "../lib/queries";
import { displayName, selfBlockRefusal, type UserDetails } from "../lib/users";
import { StillInOperationsTeams } from "./operations-teams";
import { useSignedInId } from "./signed-in";

/**
 * A User's page's Block button. It asks to confirm in a dialog, as Worker's
 * Archive does, saying a block takes effect at the User's next sign-in,
 * within a Session's hour, and which Operations teams they're still in, which
 * it doesn't remove them from. The dialog stays open while Access blocks them,
 * so can't be dismissed meanwhile. A toast says how it went: on success the
 * dialog closes, and on failure it stays open, to try again. An
 * Administrator can't block themselves, so on their own page the dialog says
 * so instead.
 */
export function Block({ user }: { user: UserDetails }) {
  const [open, setOpen] = useState(false);
  const yourself = useSignedInId() === user.id;
  const blocking = useSetBlocked(user);

  function onOpenChange(next: boolean) {
    if (!next && blocking.isPending) return;
    if (next) blocking.reset();
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <NoSymbolIcon aria-hidden className="size-4" />
          Block
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        {yourself ? (
          <DialogHeader>
            <DialogTitle>Can’t block {displayName(user)}</DialogTitle>
            <DialogDescription>{selfBlockRefusal}</DialogDescription>
          </DialogHeader>
        ) : (
          <DialogHeader>
            <DialogTitle>Block {displayName(user)}?</DialogTitle>
            <DialogDescription>
              A block takes effect at their next sign-in, within an hour. Their
              current Session continues until then.
            </DialogDescription>
          </DialogHeader>
        )}
        {!yourself && <StillInOperationsTeams id={user.id} />}
        <DialogFooter>
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              disabled={blocking.isPending}
            >
              {yourself ? "Close" : "Cancel"}
            </Button>
          </DialogClose>
          {!yourself && (
            <Button
              type="button"
              variant="destructive"
              disabled={blocking.isPending}
              onClick={() =>
                blocking.mutate(
                  { blocked: true },
                  { onSuccess: () => setOpen(false) },
                )
              }
            >
              {blocking.isPending ? "Blocking…" : "Block"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A blocked User's page's Unblock button. Unblocking is quick to undo, so it
 * doesn't ask, as Worker's Restore doesn't. A toast says how it went.
 */
export function Unblock({ user }: { user: UserDetails }) {
  const unblocking = useSetBlocked(user);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={unblocking.isPending}
      onClick={() => unblocking.mutate({ blocked: false })}
    >
      <LockOpenIcon aria-hidden className="size-4" />
      Unblock
    </Button>
  );
}

/**
 * On a Blocked User's page, checks Auth0 for remaining Connections (ADR 0102):
 * renders nothing while loading or when none remain, offers to end them when
 * any remain, and offers to retry if Auth0 couldn't be checked.
 */
export function ConnectionsLeft({ user }: { user: UserDetails }) {
  const connections = useBlockedUsersConnections(user.id, user.blocked);
  const ending = useEndConnections(user);
  if (!user.blocked) return null;
  if (connections.data?.remaining) {
    return (
      <ConnectionsNotice
        destructive
        heading="Their Connections haven’t been ended"
        body="If you unblock them before ending their Connections, External agents they connected may be able to read as them again."
        action="End Connections"
        disabled={ending.isPending}
        onAction={() => ending.mutate()}
      />
    );
  }
  if (
    connections.isError ||
    (!connections.data && connections.errorUpdatedAt > 0)
  ) {
    return (
      <ConnectionsNotice
        heading="Couldn’t check their Connections"
        body="If you unblock them, External agents they connected may still be able to read as them."
        action="Try again"
        disabled={connections.isFetching}
        onAction={() => void connections.refetch()}
      />
    );
  }
  return null;
}

function ConnectionsNotice({
  destructive = false,
  heading,
  body,
  action,
  disabled,
  onAction,
}: {
  destructive?: boolean;
  heading: string;
  body: string;
  action: string;
  disabled: boolean;
  onAction: () => void;
}) {
  return (
    <div
      role="note"
      className={`flex max-w-xl items-start justify-between gap-6 rounded-md border ${destructive ? "border-destructive" : ""}p-4 text-sm`}
    >
      <div className="flex flex-col gap-1">
        <p className="font-medium">{heading}</p>
        <p className="text-muted-foreground">{body}</p>
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={onAction}
      >
        {action}
      </Button>
    </div>
  );
}
