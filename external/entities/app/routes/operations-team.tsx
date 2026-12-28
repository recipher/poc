import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Form, Link, Outlet, redirect, useLocation } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { ArchiveOperationsTeam } from "../components/archive-operations-team";
import {
  BackToOperationsTeams,
  OperationsTeamNotFound,
} from "../components/operations-team-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  operationsTeamPageOf,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";
import {
  legalEntityCount,
  type OperationsTeam as OperationsTeamRecord,
} from "../lib/operations-teams";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/operations-team";

/**
 * The Operations team's tabs, each a child route at its address plus
 * `path`: Used by, the index, at the page's own address, then Members and
 * Changes.
 */
const tabs = [
  { label: "Used by", path: "" },
  { label: "Members", path: "/members" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Operations team, Archived or not, and how many Legal Entities it
 * operates, which its Archive needs to be none: Not found for an unknown or
 * malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [operationsTeam, usedBy] = await Promise.all([
    entities.findOperationsTeam(params.id),
    entities.listOperationsTeamUsedBy(params.id),
  ]);
  if (!operationsTeam) throw data(null, { status: 404 });
  return { operationsTeam, legalEntities: usedBy.length };
}

/**
 * Archives or restores the Operations team, as the form's `intent` says,
 * then shows its page, keeping only the list's search. An Archive is refused
 * while it operates any Legal Entity, which the page foresees but a Legal
 * Entity given it since can still bring about: the refusal, with the count,
 * is returned for the `clientAction` to say.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const intent = (await request.formData()).get("intent");
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "archive"
      ? await entities.archiveOperationsTeam(params.id)
      : intent === "restore"
        ? await entities.restoreOperationsTeam(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  const page = operationsTeamPageOf(url, params.id);
  if (!written.ok) {
    if (written.failure === "notFound") throw data(null, { status: 404 });
    return {
      refused: `it operates ${legalEntityCount(written.legalEntities)}`,
      page,
    };
  }
  return redirect(page);
}

/**
 * Says it Archived or restored the Operations team once it's done, or keeps
 * the page as it was, with an error toast, if it fails. A refused Archive
 * says why, "Couldn’t archive UK Payroll Team: it operates 2 legal
 * entities", and shows the page as it is now. Each form submits the team's
 * `operationsTeamName` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(
    serverAction,
    request,
    "operationsTeamName",
  );
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t archive ${String(form.get("operationsTeamName"))}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.operationsTeam.name ?? "Operations Teams" }];
}

/**
 * An Operations team's page, beside the list: its header, with its name,
 * whether it's Archived as a badge, its actions (Edit and Archive, or
 * Restore) and its Country and Region, above its tabs, and the tab below
 * them.
 */
export default function OperationsTeam({ loaderData }: Route.ComponentProps) {
  const { operationsTeam, legalEntities } = loaderData;
  useLeaveUnsaved();
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useOperationsTeamSearch();
  const base = `/teams/${operationsTeam.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToOperationsTeams />}
        title={operationsTeam.name}
        badges={operationsTeam.archived && <ArchivedBadge />}
        actions={
          <Actions
            operationsTeam={operationsTeam}
            legalEntities={legalEntities}
            search={search}
          />
        }
        details={[
          {
            label: "Country",
            value: (
              <CountryAndRegion
                country={operationsTeam.country}
                region={operationsTeam.region}
              />
            ),
          },
        ]}
      />
      <TabBar
        label="Operations team"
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
 * What an Administrator may do with the Operations team: Edit and Archive,
 * or Restore once it's Archived.
 */
function Actions({
  operationsTeam,
  legalEntities,
  search,
}: {
  operationsTeam: OperationsTeamRecord;
  legalEntities: number;
  search: string;
}) {
  if (operationsTeam.archived) {
    // Restoring is quick to undo, and never clashes on name, so it doesn't
    // ask.
    return (
      <Form method="post">
        <input
          type="hidden"
          name="operationsTeamName"
          value={operationsTeam.name}
        />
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
    );
  }
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link to={{ pathname: `/teams/${operationsTeam.id}/edit`, search }}>
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      <ArchiveOperationsTeam
        name={operationsTeam.name}
        legalEntities={legalEntities}
      />
    </div>
  );
}

/**
 * An unknown Operations team: not found, beside the list. Anything else
 * goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <OperationsTeamNotFound error={error} />;
}
