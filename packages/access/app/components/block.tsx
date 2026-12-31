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
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  useBlockedUsersConnections,
  useEndConnections,
  useSetBlocked,
} from "../lib/queries";
import { displayName, selfBlockRefusal, type UserDetails } from "../lib/users";
import { StillInOperationsTeams } from "./operations-teams";
import { useSignedInId } from "./signed-in";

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

/** Unblocking is quick to undo, so it skips confirmation (like Worker's Restore). */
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

/** Checks Auth0 for remaining Connections on a Blocked User (ADR 0102). */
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
      className={cn(
        "flex max-w-xl items-start justify-between gap-6 rounded-md border p-4 text-sm",
        destructive && "border-destructive",
      )}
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
