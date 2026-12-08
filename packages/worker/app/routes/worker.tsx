import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { TabBar } from "@poc/ui/components/tab-bar";
import { useNudges } from "@poc/nudge/react-router";
import { PrototypeSwitcher } from "@poc/ui/components/prototype-switcher";
import {
  data,
  Form,
  Link,
  Outlet,
  useLocation,
  useSearchParams,
} from "react-router";

import { ArchiveWorker } from "../components/archive-worker";
import {
  WorkerHeaderPrototype,
  useWorkerHeaderVariant,
  workerHeaderVariants,
} from "../components/worker-header.prototype";
import {
  workerDataContext,
  type WorkerWithAccount,
} from "../data/workers.server";
import { useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";
import { toWorker } from "../lib/worker-form.server";

import type { Route } from "./+types/worker";

/** What the Worker's page hands its tabs: the Worker it loaded. */
export interface WorkerOutletContext {
  worker: WorkerWithAccount;
}

/**
 * The Worker's tabs, each a child route at the Worker's address plus
 * `path`. Another tab is another child route and another entry here.
 */
const tabs = [
  { label: "Details", path: "" },
  { label: "Changes", path: "/changes" },
];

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
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

/**
 * A Worker's page: its header, with Edit, Archive or Restore, above its
 * tabs, and the current tab below them.
 */
export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = `/workers/${worker.id}`;
  // Changes to this Worker show without a reload; other Workers' don't
  // refetch it.
  useNudges({ kinds: ["worker"], id: worker.id });
  useSubmissionToast();
  const variant = useWorkerHeaderVariant();
  const [, setSearchParams] = useSearchParams();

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
      <WorkerHeaderPrototype
        variant={variant}
        worker={worker}
        actions={
          worker.archived ? (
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
          )
        }
      >
        <TabBar
          label="Worker"
          tabs={tabs.map((tab) => ({
            // PROTOTYPE: with details in the header, the index tab is Notes.
            label: variant !== "A" && tab.path === "" ? "Notes" : tab.label,
            href: `${base}${tab.path}${search}`,
            current: path === `${base}${tab.path}`,
          }))}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        />
        <Outlet context={{ worker } satisfies WorkerOutletContext} />
      </WorkerHeaderPrototype>
      <PrototypeSwitcher
        variants={workerHeaderVariants}
        current={variant}
        onChange={(key) =>
          setSearchParams(
            (params) => {
              params.set("variant", key);
              return params;
            },
            { replace: true, preventScrollReset: true },
          )
        }
      />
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
