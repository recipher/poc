import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";
import { useNudges } from "@poc/nudge/react-router";
import { data, Form, Link, Outlet, useLocation } from "react-router";

import { ArchiveWorker } from "../components/archive-worker";
import { WorkerAccount } from "../components/worker-account";
import { workerDataContext } from "../data/workers.server";
import { useListSearch } from "../lib/search";
import {
  viewableAccounts,
  workerActions,
  workerPageActions,
} from "../lib/worker-actions.server";
import {
  failurePrefixFor,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";
import { toWorker } from "../lib/worker-form.server";

import type { Route } from "./+types/worker";

/**
 * The Worker's tabs, each a child route at the Worker's address plus
 * `path`. Another tab is another child route and another entry here.
 */
const tabs = [
  { label: "Notes", path: "" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Worker, with what the User may do with it, and whether they may view
 * its Account. Not found if they may not view the Worker.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const may = await workerActions(context, params.id, workerPageActions);
  const worker = await context.get(workerDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  const accountViewable = worker.accountId
    ? (await viewableAccounts(context, [worker.accountId])).length > 0
    : false;
  return { worker, may, accountViewable };
}

/**
 * Archives or restores the Worker, as the form's `intent` says, if FGA,
 * asked with `HIGHER_CONSISTENCY`, says the User may.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const may = await workerActions(context, params.id, ["can_archive"], {
    mutation: true,
  });
  if (!may.can_archive) throw data(null, { status: 403 });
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
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

/**
 * A Worker's page: its header, with the Edit, Archive or Restore the User
 * may use and the Worker's details, above its tabs, so the details show on
 * every tab, and the current tab below them.
 */
export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker, may, accountViewable } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = `/workers/${worker.id}`;
  // Changes to this Worker show without a reload; other Workers' don't
  // refetch it.
  useNudges({ kinds: ["worker"], id: worker.id });
  useSubmissionToast();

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
      <RecordHeader
        title={worker.name}
        badges={worker.archived && <ArchivedBadge />}
        actions={
          worker.archived ? (
            // Restoring is quick to undo, so it doesn't ask.
            may.can_archive && (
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
            )
          ) : (
            <div className="flex gap-2">
              {may.can_edit && (
                <Button variant="outline" size="sm" asChild>
                  <Link to={{ pathname: `/workers/${worker.id}/edit`, search }}>
                    <PencilIcon aria-hidden className="size-4" />
                    Edit
                  </Link>
                </Button>
              )}
              {may.can_archive && <ArchiveWorker name={worker.name} />}
            </div>
          )
        }
        summary={
          <>
            <span>{worker.role}</span>
            <WorkerStatusBadge status={worker.status} />
            {worker.accountId ? (
              <span className="text-foreground">
                <WorkerAccount
                  accountId={worker.accountId}
                  account={worker.account}
                  linked={accountViewable}
                />
              </span>
            ) : (
              // Only here: elsewhere, such as the Changes tab, it's "None".
              <span>Not allocated</span>
            )}
          </>
        }
        details={[
          { label: "Location", value: worker.location },
          {
            label: "Country",
            value: <CountryWithFlag country={worker.country} />,
          },
          {
            label: "Email",
            value: (
              <a href={`mailto:${worker.email}`} className="underline">
                {worker.email}
              </a>
            ),
          },
          { label: "Started", value: formatDate(worker.startDate) },
        ]}
      />
      <TabBar
        label="Worker"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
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
