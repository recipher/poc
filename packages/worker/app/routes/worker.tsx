import { PencilIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import { ArchiveDialog } from "@poc/ui/patterns/confirm-dialog";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { RecordProfile } from "@poc/ui/patterns/record-profile";
import { RestoreButton } from "@poc/ui/patterns/restore-button";
import { TabBar } from "@poc/ui/components/tab-bar";
import { useNudges } from "@poc/nudge/react-router";
import { askFga, recordActions } from "@poc/fga/react-router.server";
import {
  toastSubmission,
  useOneRecord,
  useOwnFormAction,
  useSubmission,
} from "@poc/ui/react-router";
import { data, Form, Link, Outlet, useLocation } from "react-router";

import { workerIdentity } from "../components/worker-identity";
import { WorkerNotFound } from "../components/worker-not-found";
import { workerDataContext } from "../data/workers.server";
import { workerNoun } from "../lib/noun";
import { useListSearch } from "../lib/search";
import {
  isAdministrator,
  workerPageActions,
} from "../lib/worker-actions.server";
import { toWorker } from "../lib/worker-form.server";
import { workerToasts } from "../lib/worker-toasts";

import type { Route } from "./+types/worker";

const tabs = [
  { label: "Notes", path: "" },
  { label: "Changes", path: "/changes" },
];

/** Uses `findWorkerAs`, matching `get_worker`, so the page and Tool agree on visibility. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const [viewed, administrator] = await Promise.all([
    askFga(context, (asker) =>
      context
        .get(workerDataContext)
        .findWorkerAs(asker, params.id, workerPageActions),
    ),
    isAdministrator(context),
  ]);
  if (!viewed) throw data(null, { status: 404 });
  const { may, accountViewable, payGroupViewable, ...worker } = viewed;
  return { worker, may, accountViewable, payGroupViewable, administrator };
}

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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, workerToasts);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker, may, accountViewable, payGroupViewable, administrator } =
    loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const action = useOwnFormAction();
  const oneWorker = useOneRecord();
  const archiving = useSubmission({ intent: "archive" });
  const restoring = useSubmission({ intent: "restore" });
  const base = `/workers/${worker.id}`;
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
          <Form method="post" action={action}>
            <input type="hidden" name="name" value={worker.name} />
            <RestoreButton saving={restoring.running} />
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
            {may.can_archive && (
              <ArchiveDialog
                noun={workerNoun}
                name={worker.name}
                {...archiving}
                renderForm={({ children, ...props }) => (
                  <Form method="post" action={action} {...props}>
                    <input type="hidden" name="intent" value="archive" />
                    <input type="hidden" name="name" value={worker.name} />
                    {children}
                  </Form>
                )}
              />
            )}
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
      <RecordHeader {...identity} />
      {tabBar}
      <Outlet />
    </article>
  );
}

/** Separate component so `useNudges` only mounts when the Worker has an Account. */
function HearsAccount({ id }: { id: string }) {
  useNudges({ kinds: ["account"], id });
  return null;
}

/**
 * Until the Copy knows the Pay group, its Legal Entity isn't known, so only
 * the Pay group's Nudge is heard until it arrives.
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

function HearsLegalEntity({ id }: { id: string }) {
  useNudges({ kinds: ["legal-entity"], id });
  return null;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <WorkerNotFound error={error} />;
}
