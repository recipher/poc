import { LinkIcon } from "@heroicons/react/20/solid";
import { stopsWithinMinutes } from "@poc/gateway/contract";
import { Button } from "@poc/ui/components/button";
import { toastSuccess } from "@poc/ui/components/sonner";
import type { Noun } from "@poc/ui/lib/noun";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { CouldntLoad, NothingYet } from "@poc/ui/patterns/empty-state";
import { useEffect } from "react";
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

/** Returns 502 on Auth0 failure so the page isn't revalidated and the Connection stays listed. */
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

const refusals = {
  notAvailable: "Connections aren’t available on this stage.",
  impersonating:
    "You’re impersonating this User, so you can’t see or end their Connections. Only they can.",
};

type Outcome = Route.ComponentProps["actionData"];

/** Connected External agents (ADR 0102). */
export default function Connections({ loaderData }: Route.ComponentProps) {
  // One for the whole Section, as a row goes once it's disconnected.
  const fetcher = useFetcher<typeof action>();
  const { data: outcome, state } = fetcher;

  useEffect(() => {
    // Once the dialog that asked has closed, which would hide a toast.
    if (state !== "idle" || !outcome || outcome.failure) return;
    toastSuccess(
      `Disconnected ${outcome.name}. It can take up to ${stopsWithinMinutes} minutes to stop.`,
    );
  }, [outcome, state]);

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

const noun: Noun = {
  one: "Connection",
  many: "Connections",
  a: "a",
  it: "it",
};

function Unread() {
  const { revalidate, state } = useRevalidator();
  return (
    <CouldntLoad
      noun={noun}
      retrying={state === "loading"}
      onRetry={() => void revalidate()}
    />
  );
}

function NoConnections({ gateway }: { gateway: string }) {
  return (
    <div className="flex max-w-xl flex-col text-center text-sm">
      <NothingYet icon={LinkIcon} noun={noun} />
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
  fetcher: FetcherWithComponents<Outcome>;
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

const unknownName = "Unknown External agent";

function Disconnect({
  clientId,
  name,
  fetcher,
}: {
  clientId: string;
  name: string;
  fetcher: FetcherWithComponents<Outcome>;
}) {
  const failure = fetcher.data?.failure;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm" aria-label={`Disconnect ${name}`}>
          Disconnect
        </Button>
      }
      verb="Disconnect"
      record={name}
      text={
        <p>
          It stops reading as you, on every device you use it on. That can take
          up to {stopsWithinMinutes} minutes. To use it again, you’ll need to
          connect it again.
        </p>
      }
      running={fetcher.state !== "idle"}
      error={
        failure === "failed"
          ? `Couldn’t disconnect ${name}, so it can still read as you. Try again.`
          : failure && refusals[failure]
      }
      renderForm={({ children, ...form }) => (
        <fetcher.Form method="post" {...form}>
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="name" value={name} />
          {children}
        </fetcher.Form>
      )}
    />
  );
}
