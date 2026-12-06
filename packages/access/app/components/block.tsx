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

import { useSetBlocked } from "../lib/queries";
import { displayName, selfBlockRefusal, type UserDetails } from "../lib/users";
import { useSignedInId } from "./signed-in";

/**
 * A User's page's Block button. It asks to confirm in a dialog, as Worker's
 * Archive does, saying a block takes effect at the User's next sign-in,
 * within a Session's hour. The dialog stays open while Access blocks them,
 * so can't be dismissed meanwhile, and shows any error. An Administrator
 * can't block themselves, so on their own page the dialog says so instead.
 */
export function Block({ user }: { user: UserDetails }) {
  const [open, setOpen] = useState(false);
  const yourself = useSignedInId() === user.id;
  const blocking = useSetBlocked(user.id);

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
        {blocking.error && (
          <p role="alert" className="text-sm text-destructive">
            Couldn’t block this User: {blocking.error.message}
          </p>
        )}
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
 * doesn't ask, as Worker's Restore doesn't. Any error shows below it, across
 * the page's header, which wraps to fit it.
 */
export function Unblock({ user }: { user: UserDetails }) {
  const unblocking = useSetBlocked(user.id);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={unblocking.isPending}
        onClick={() => unblocking.mutate({ blocked: false })}
      >
        <LockOpenIcon aria-hidden className="size-4" />
        Unblock
      </Button>
      {unblocking.error && (
        <p role="alert" className="basis-full text-destructive">
          Couldn’t unblock this User: {unblocking.error.message}
        </p>
      )}
    </>
  );
}
