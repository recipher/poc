import { ChangesTab, type ChangeField } from "@poc/ui/components/changes-tab";
import { Link, useLocation } from "react-router";

import { workerDataContext, type Worker } from "../data/workers.server";
import { changesPageOf, changesSearchFor, listSearchOf } from "../lib/search";

import type { Route } from "./+types/worker-changes";

/**
 * A Worker's fields, in the order the Changes tab lists them. Each shows by
 * its key and raw value for now.
 */
const fields = {
  name: {},
  role: {},
  status: {},
  location: {},
  country: {},
  email: {},
  startDate: {},
  accountId: {},
  archived: {},
} satisfies Record<Exclude<keyof Worker, "id">, ChangeField>;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const page = changesPageOf(new URL(request.url).search);
  return context.get(workerDataContext).listChanges(params.id, { page });
}

/**
 * The Worker's Changes tab: a page of its History, newest first. Its page
 * is `changes-page`, which only its own Pager sets.
 */
export default function WorkerChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) => pathname + changesSearchFor(listSearchOf(search), to)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
