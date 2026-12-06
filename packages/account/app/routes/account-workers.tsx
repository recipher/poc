import { ShellLink } from "@poc/frame/react-router";
import { Flag } from "@poc/ui/components/flag";
import { countries, type Country } from "@poc/ui/lib/countries";

import { WorkerStatusBadge } from "../components/badges";
import { accountDataContext } from "../data/accounts.server";

import type { Route } from "./+types/account-workers";

export async function loader({ params, context }: Route.LoaderArgs) {
  return {
    workers: await context
      .get(accountDataContext)
      .listAccountWorkers(params.id),
  };
}

/** Worker decides a Worker's country, so the Copy holds it as plain text. */
const isCountry = (code: string): code is Country =>
  (countries as readonly string[]).includes(code);

/**
 * The Account's Workers tab: the Workers who work for it, as Worker's list
 * shows them, each linked to its page in Worker through the Shell.
 */
export default function AccountWorkers({ loaderData }: Route.ComponentProps) {
  const { workers } = loaderData;

  if (workers.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No workers for this account.
      </p>
    );
  }

  return (
    <ul aria-label="Workers" className="flex flex-col gap-1">
      {workers.map((worker) => (
        <li key={worker.id}>
          <ShellLink
            app="worker"
            to={`/workers/${worker.id}`}
            className="flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted"
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              {isCountry(worker.country) && (
                <Flag
                  country={worker.country}
                  className="h-4 w-auto shrink-0"
                />
              )}
              <span className="flex flex-col">
                <span className="font-medium">{worker.name}</span>
                <span className="text-sm text-muted-foreground">
                  {worker.role}
                </span>
              </span>
            </span>
            <WorkerStatusBadge status={worker.status} />
          </ShellLink>
        </li>
      ))}
    </ul>
  );
}
