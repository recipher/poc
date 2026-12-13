import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import { RecordHeader } from "@poc/ui/components/record-header";
import { RecordProfile } from "@poc/ui/components/record-profile";
import { TabBar } from "@poc/ui/components/tab-bar";
import { useNudges } from "@poc/nudge/react-router";
import { recordActions } from "@poc/fga/react-router.server";
import { data, Form, Link, Outlet, useLocation } from "react-router";

import { ArchiveWorker } from "../components/archive-worker";
import { workerIdentity } from "../components/worker-identity";
import { workerDataContext } from "../data/workers.server";
import { useOneRecord } from "@poc/chrome/one-record";
import { useListSearch } from "../lib/search";
import {
  isAdministrator,
  workerAccountViewable,
  workerPayGroupViewable,
  workerPageActions,
} from "../lib/worker-actions.server";
import { toastSubmission } from "../lib/submission-toast";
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
 * The Worker, with what the User may do with it, whether they may view its
 * Account, whether they may follow its Pay group into Entities, and
 * whether they're an Administrator. Not found if they may not view the
 * Worker.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const may = await recordActions(
    context,
    `worker:${params.id}`,
    workerPageActions,
  );
  const worker = await context.get(workerDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  const [accountViewable, payGroupViewable, administrator] = await Promise.all([
    workerAccountViewable(context, worker),
    workerPayGroupViewable(context, worker),
    isAdministrator(context),
  ]);
  return { worker, may, accountViewable, payGroupViewable, administrator };
}

/**
 * Archives or restores the Worker, as the form's `intent` says, if FGA,
 * asked with `HIGHER_CONSISTENCY`, says the User may.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const may = await recordActions(
    context,
    `worker:${params.id}`,
    ["can_archive"],
    {
      mutation: true,
    },
  );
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
 * Says it Archived or restored the Worker once it's done, or keeps the page
 * as it was, with an error toast, if it fails. Each form submits the
 * Worker's `name` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

/**
 * A Worker's page: its header, with the Edit, Archive or Restore the User
 * may use and the Worker's details, above its tabs, so the details show on
 * every tab, and the current tab below them. When it's the only Worker the
 * User sees, its profile is the profile split's left pane and its tabs the
 * right, with no way back to a list.
 */
export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker, may, accountViewable, payGroupViewable, administrator } =
    loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const oneWorker = useOneRecord();
  const base = `/workers/${worker.id}`;
  // Changes to this Worker show without a reload; other Workers' don't
  // refetch it.
  useNudges({ kinds: ["worker"], id: worker.id });

  const identity = {
    ...workerIdentity(worker, {
      accountViewable,
      payGroupViewable,
      administrator,
    }),
    actions: worker.archived
      ? // Restoring is quick to undo, so it doesn't ask.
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
      : (may.can_edit || may.can_archive) && (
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
        ),
  };
  const tabBar = (
    <TabBar
      label="Worker"
      tabs={tabs.map((tab) => ({
        label: tab.label,
        href: `${base}${tab.path}${search}`,
        current: path === `${base}${tab.path}`,
      }))}
      renderLink={({ href, ...props }) => <Link to={href} {...props} />}
    />
  );

  if (oneWorker) {
    return (
      <ProfileSplit label="Worker" profile={<RecordProfile {...identity} />}>
        {worker.accountId && <HearsAccount id={worker.accountId} />}
        {worker.payGroupId && (
          <HearsPayGroup
            id={worker.payGroupId}
            legalEntityId={worker.payGroup?.legalEntityId}
          />
        )}
        {tabBar}
        <Outlet />
      </ProfileSplit>
    );
  }
  return (
    <article className="flex flex-col gap-4">
      {worker.accountId && <HearsAccount id={worker.accountId} />}
      {worker.payGroupId && (
        <HearsPayGroup
          id={worker.payGroupId}
          legalEntityId={worker.payGroup?.legalEntityId}
        />
      )}
      <RecordHeader
        {...identity}
        back={
          <Link
            to={{ pathname: "/", search }}
            aria-label="All workers"
            className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted md:hidden"
          >
            <ArrowLeftIcon aria-hidden className="size-5" />
          </Link>
        }
      />
      {tabBar}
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

/**
 * Changes to the Worker's Pay group or its Legal Entity, such as a name or
 * an Archive in Entities, show without a reload once Worker's Copies have
 * them; others don't refetch the page. Until the Copy knows the Pay group,
 * its Legal Entity isn't known, so only the Pay group's Nudge is heard,
 * which brings it.
 */
function HearsPayGroup({
  id,
  legalEntityId,
}: {
  id: string;
  legalEntityId: string | undefined;
}) {
  useNudges({ kinds: ["pay-group"], id });
  return legalEntityId ? <HearsLegalEntity id={legalEntityId} /> : null;
}

/** Changes to the Worker's Pay group's Legal Entity, as `HearsPayGroup`. */
function HearsLegalEntity({ id }: { id: string }) {
  useNudges({ kinds: ["legal-entity"], id });
  return null;
}
