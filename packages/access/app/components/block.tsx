"use client";

import { LockOpenIcon, NoSymbolIcon } from "@heroicons/react/16/solid";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useId } from "react";

import { useConfirmed } from "../lib/confirmed";
import {
  useBlockedUsersConnections,
  useEndConnections,
  useSetBlocked,
} from "../lib/queries";
import { displayName, selfBlockRefusal, type UserDetails } from "../lib/users";
import { FocusKept } from "./focus-kept";
import { StillInOperationsTeams } from "./operations-teams";
import { useSignedInId } from "./signed-in";

export function Block({ user }: { user: UserDetails }) {
  const yourself = useSignedInId() === user.id;
  const blocking = useSetBlocked(user);
  const confirmed = useConfirmed(`block ${displayName(user)}`, () =>
    blocking.mutateAsync({ blocked: true }),
  );
  const reason = useId();
  const button = (
    <Button
      variant="outline"
      size="sm"
      disabled={yourself}
      aria-describedby={yourself ? reason : undefined}
    >
      <NoSymbolIcon aria-hidden className="size-4" />
      Block
    </Button>
  );

  if (yourself) {
    return (
      <div className="flex flex-col items-end gap-1">
        {button}
        <p id={reason} className="text-xs text-muted-foreground">
          {selfBlockRefusal}
        </p>
      </div>
    );
  }
  return (
    <ConfirmDialog
      trigger={button}
      verb="Block"
      record={displayName(user)}
      text={
        <p>
          A block takes effect at their next sign-in, within an hour. Their
          current Session continues until then. You can unblock them again.
        </p>
      }
      {...confirmed}
    >
      <StillInOperationsTeams id={user.id} />
    </ConfirmDialog>
  );
}

/** Unblocking is quick to undo, so it skips confirmation (like Worker's Restore). */
export function Unblock({ user }: { user: UserDetails }) {
  const unblocking = useSetBlocked(user);
  return (
    <FocusKept>
      <Button
        variant="outline"
        size="sm"
        disabled={unblocking.isPending}
        onClick={() => unblocking.mutate({ blocked: false })}
      >
        <LockOpenIcon aria-hidden className="size-4" />
        Unblock
      </Button>
    </FocusKept>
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
        tone="critical"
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
        tone="warning"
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
  tone,
  heading,
  body,
  action,
  disabled,
  onAction,
}: {
  tone: "critical" | "warning";
  heading: string;
  body: string;
  action: string;
  disabled: boolean;
  onAction: () => void;
}) {
  return (
    <FocusKept className="max-w-xl">
      <Alert role="note" tone={tone}>
        <AlertTitle>{heading}</AlertTitle>
        <AlertDescription>{body}</AlertDescription>
        <Button
          variant="outline"
          size="sm"
          className="col-start-2 mt-2 justify-self-start"
          disabled={disabled}
          onClick={onAction}
        >
          {action}
        </Button>
      </Alert>
    </FocusKept>
  );
}
