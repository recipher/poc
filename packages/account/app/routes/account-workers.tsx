import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { newWorkerPage, workerPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";
import { isCountry } from "@poc/ui/lib/countries";
import { recordActions } from "@poc/fga/react-router.server";
import { Link, redirect, useLocation, useParams } from "react-router";

import { accountDataContext } from "../data/accounts.server";
import { accountPath } from "../lib/account-path";
import { workerNoun } from "../lib/noun";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";

import type { Route } from "./+types/account-workers";

/**
 * A page of the Account's Workers, and whether the User may add one. A User
 * who may view the Account but not its Workers (`can_view_workers`), a
 * Payroll manager (ADR 0062) or an Account team member (ADR 0123), goes to
 * its Legal Entities tab instead.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const may = await recordActions(context, `account:${params.id}`, [
    "can_view_workers",
    "can_add_worker",
  ]);
  if (!may.can_view_workers) {
    throw redirect(accountPath(request, params.id, "/legal-entities"));
  }
  const page = tabPageOf(new URL(request.url).search, "workers-page");
  const workers = await context
    .get(accountDataContext)
    .listAccountWorkers(params.id, { page });
  return { ...workers, canAddWorker: may.can_add_worker };
}

/**
 * The Account's Workers tab, at the Account's own address: a page of the Workers who work for it, as
 * Worker's list shows them, each linked to its page in Worker through the
 * Shell. Its page is `workers-page`, which only its own Pager sets.
 *
 * It refetches on any `worker` Nudge, not just its own Workers': a change to
 * any Worker can move them into or out of this Account's list.
 *
 * Under its paging, for a User with `can_add_worker` on the Account, Add
 * opens Worker's new Worker form through the Shell with the Account filled
 * in, so an Account Owner can always add a Worker from their Account.
 */
export default function AccountWorkers({ loaderData }: Route.ComponentProps) {
  const { workers, page, pages, size, total, canAddWorker } = loaderData;
  const { pathname, search } = useLocation();
  const { id } = useParams();
  useNudges({ kinds: ["worker"] });

  if (workers.length === 0) {
    return (
      <NothingYet
        icon={UsersIcon}
        noun={workerNoun}
        renderAdd={
          canAddWorker && id
            ? (props) => (
                <ShellLink {...newWorkerPage({ account: id })} {...props} />
              )
            : undefined
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Workers" className="flex flex-col gap-1">
        {workers.map((worker) => (
          <li key={worker.id}>
            <ShellLink
              {...workerPage(worker.id)}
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
      {/* Previous and Next keep the list's search, so it doesn't reset. */}
      <Pager
        label="Workers pages"
        page={page}
        pages={pages}
        size={size}
        total={total}
        href={(to) =>
          pathname + tabSearchFor(listSearchOf(search), "workers-page", to)
        }
        renderLink={({ href, ...props }) => (
          <Link to={href} preventScrollReset {...props} />
        )}
      />
      {canAddWorker && id && <AddWorker accountId={id} />}
    </div>
  );
}

/**
 * Add, to Worker's new Worker form through the Shell, with the Account
 * `accountId` filled in (`?account=`, which Worker checks against the form's
 * Account choices).
 */
function AddWorker({ accountId }: { accountId: string }) {
  return (
    <div>
      <Button size="sm" asChild>
        <ShellLink {...newWorkerPage({ account: accountId })}>
          <PlusIcon aria-hidden className="size-4" />
          Add Worker
        </ShellLink>
      </Button>
    </div>
  );
}
