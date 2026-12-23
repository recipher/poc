import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { stopsWithinMinutes } from "@poc/gateway/contract";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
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
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect, useState } from "react";
import {
  data,
  type FetcherWithComponents,
  useFetcher,
  useRevalidator,
} from "react-router";

import {
  type ConnectedAgent,
  settingsDataContext,
} from "../data/settings.server";

import type { Route } from "./+types/connections";

/** Auth0 failing is said on the page, never shown as having none. */
export async function loader({ context }: Route.LoaderArgs) {
  try {
    const found = await context.get(settingsDataContext).connections();
    return found.ok ? found.value : { failure: found.failure };
  } catch (error) {
    console.error(error);
    return { failure: "failed" as const };
  }
}

/**
 * Disconnects the External agent the form names, answering with its `name`
 * as the page showed it. Auth0 failing answers `failed`, with a 502 so the
 * page isn't reloaded and the Connection stays listed.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const clientId = form.get("clientId");
  if (typeof clientId !== "string" || !clientId) {
    throw data(null, { status: 400 });
  }
  const name = String(form.get("name"));
  try {
    const ended = await context.get(settingsDataContext).disconnect(clientId);
    return { name, failure: ended.ok ? undefined : ended.failure };
  } catch (error) {
    console.error(error);
    return data({ name, failure: "failed" as const }, { status: 502 });
  }
}

/** Why there's nothing to list or disconnect, in words. */
const refusals = {
  notAvailable: "Connections aren’t available on this stage.",
  impersonating:
    "You’re impersonating this User, so you can’t see or end their Connections. Only they can.",
};

/**
 * The Connections Section: the External agents that can read as the User, and
 * Disconnect for each (ADR 0102). During an Impersonation it shows none of
 * the Impersonated User's.
 */
export default function Connections({ loaderData }: Route.ComponentProps) {
  // One for the whole Section, as a row goes once it's disconnected.
  const fetcher = useFetcher<typeof action>();
  const outcome = fetcher.data;

  useEffect(() => {
    if (!outcome) return;
    const { name, failure } = outcome;
    if (!failure) {
      toastSuccess(
        `Disconnected ${name}. It can take up to ${stopsWithinMinutes} minutes to stop.`,
      );
    } else if (failure === "failed") {
      toastError(
        `Couldn’t disconnect ${name}, so it can still read as you. Try again.`,
      );
    } else {
      toastError(refusals[failure]);
    }
  }, [outcome]);

  return (
    <section
      aria-labelledby="connections-heading"
      className="flex flex-col gap-4"
    >
      <h2 id="connections-heading" className="text-xl font-semibold">
        Connections
      </h2>
      {!("failure" in loaderData) ? (
        <>
          <p className="max-w-xl text-sm text-muted-foreground">
            A Connection lets an External agent, an AI application such as
            Claude, read what you can see. Signing out leaves it in place.
          </p>
          {loaderData.agents.length > 0 ? (
            <Connected agents={loaderData.agents} fetcher={fetcher} />
          ) : (
            <NoConnections gateway={loaderData.gateway} />
          )}
        </>
      ) : loaderData.failure === "failed" ? (
        <Unread />
      ) : (
        <p className="text-sm text-muted-foreground">
          {refusals[loaderData.failure]}
        </p>
      )}
    </section>
  );
}

/** Auth0 couldn't be read, so the page can't say what's connected. */
function Unread() {
  const { revalidate, state } = useRevalidator();
  return (
    <div className="flex items-center gap-4">
      <p role="alert" className="text-sm text-destructive">
        Couldn’t load your Connections, so any you have may still be in place.
      </p>
      <Button
        variant="outline"
        size="sm"
        disabled={state === "loading"}
        onClick={() => void revalidate()}
      >
        Try again
      </Button>
    </div>
  );
}

function NoConnections({ gateway }: { gateway: string }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      {/* A `note`, not an `alert`: having none is nothing to interrupt a
          screen reader for. */}
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>You have no Connections.</AlertTitle>
      </Alert>
      <p>
        To make one, add this address in the External agent, then sign in:{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 select-all">
          {gateway}
        </code>
      </p>
    </div>
  );
}

function Connected({
  agents,
  fetcher,
}: {
  agents: ConnectedAgent[];
  fetcher: FetcherWithComponents<unknown>;
}) {
  return (
    <>
      <ul aria-label="Your Connections" className="max-w-xl divide-y">
        {agents.map(({ clientId, name }) => (
          <li
            key={clientId}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{name ?? unknownName}</span>
              {!name && (
                <span className="text-xs text-muted-foreground">
                  This isn’t one we’ve approved. If you don’t know what it is,
                  disconnect it.
                </span>
              )}
            </div>
            <Disconnect
              clientId={clientId}
              name={name ?? unknownName}
              fetcher={fetcher}
            />
          </li>
        ))}
      </ul>
      <p className="max-w-xl text-sm text-muted-foreground">
        Disconnecting inside an External agent, such as in Claude’s own
        settings, isn’t enough: it’s still listed here until you disconnect it
        here too.
      </p>
    </>
  );
}

/** What an External agent that isn't on the approved list is called. */
const unknownName = "Unknown External agent";

/**
 * An External agent's Disconnect button. It asks to confirm in a dialog,
 * which closes as it's sent, so the outcome's toast shows on the page.
 */
function Disconnect({
  clientId,
  name,
  fetcher,
}: {
  clientId: string;
  name: string;
  fetcher: FetcherWithComponents<unknown>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Disconnect ${name}`}
          disabled={fetcher.state !== "idle"}
        >
          Disconnect
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Disconnect {name}?</DialogTitle>
          <DialogDescription>
            It stops reading as you, on every device you use it on. That can
            take up to {stopsWithinMinutes} minutes. To use it again, you’ll
            need to connect it again.
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="name" value={name} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive">
              Disconnect
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
