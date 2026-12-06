import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { useNudges } from "@poc/nudge/react-router";
import { data, Form, Link, useLocation } from "react-router";

import { ArchiveWorker } from "../components/archive-worker";
import { WorkerAccount } from "../components/worker-account";
import { workerDataContext } from "../data/workers.server";
import { formatDate } from "../lib/format";
import {
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";
import { toWorker } from "../lib/worker-form.server";

import type { Route } from "./+types/worker";

export async function loader({ params, context }: Route.LoaderArgs) {
  const worker = await context.get(workerDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  return { worker };
}

/** Archives or restores the Worker, as the form's `intent` says. */
export async function action({ request, params, context }: Route.ActionArgs) {
  const intent = (await request.formData()).get("intent");
  const workers = context.get(workerDataContext);
  const written =
    intent === "archive"
      ? await workers.archiveWorker(params.id)
      : intent === "restore"
        ? await workers.restoreWorker(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) throw data(null, { status: 404 });
  return toWorker(request, params.id);
}

/**
 * Keeps the page as it was, with an error toast, if an Archive or restore
 * fails. Each form submits the Worker's `name` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const verb = form.get("intent") === "archive" ? "archive" : "restore";
  return toastUnexpectedFailure(
    serverAction,
    `Couldn't ${verb} ${form.get("name")}`,
  );
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker } = loaderData;
  const { search } = useLocation();
  // Changes to this Worker show without a reload; other Workers' don't
  // refetch it.
  useNudges({ kinds: ["worker"], id: worker.id });
  useSubmissionToast(
    (submitted) =>
      `${submitted.get("intent") === "archive" ? "Archived" : "Restored"} ${worker.name}`,
  );

  return (
    <article className="flex flex-col gap-4">
      {worker.accountId && <HearsAccount id={worker.accountId} />}
      <Link
        to={{ pathname: "/", search }}
        aria-label="All workers"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{worker.name}</h2>
            {worker.archived && <ArchivedBadge />}
          </div>
          <p className="text-sm text-muted-foreground">{worker.role}</p>
        </div>
        {worker.archived ? (
          // Restoring is quick to undo, so it doesn't ask.
          <Form method="post">
            <input type="hidden" name="name" value={worker.name} />
            <Button
              type="submit"
              name="intent"
              value="restore"
              variant="outline"
              size="sm"
            >
              <ArrowUturnLeftIcon aria-hidden className="size-4" />
              Restore
            </Button>
          </Form>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to={{ pathname: `/workers/${worker.id}/edit`, search }}>
                <PencilIcon aria-hidden className="size-4" />
                Edit
              </Link>
            </Button>
            <ArchiveWorker name={worker.name} />
          </div>
        )}
      </header>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Account</dt>
        <dd>
          <WorkerAccount
            accountId={worker.accountId}
            account={worker.account}
          />
        </dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <WorkerStatusBadge status={worker.status} />
        </dd>
        <dt className="text-muted-foreground">Location</dt>
        <dd>{worker.location}</dd>
        <dt className="text-muted-foreground">Country</dt>
        <dd>
          <CountryWithFlag country={worker.country} />
        </dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>
          <a href={`mailto:${worker.email}`} className="underline">
            {worker.email}
          </a>
        </dd>
        <dt className="text-muted-foreground">Started</dt>
        <dd>{formatDate(worker.startDate)}</dd>
      </dl>
      {/* Far enough down that opening `#notes` has to scroll to it. */}
      <section id="notes" className="mt-[150vh]">
        <h3 className="text-lg font-semibold">Notes</h3>
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      </section>
    </article>
  );
}

/**
 * Changes to the Worker's Account, such as its name, show without a reload
 * once Worker's Copy has them; other Accounts' don't refetch the page. A
 * component of its own, since a Worker with no Account has none to hear.
 */
function HearsAccount({ id }: { id: string }) {
  useNudges({ kinds: ["account"], id });
  return null;
}
