import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import {
  data,
  isRouteErrorResponse,
  Link,
  Outlet,
  redirect,
  useLocation,
} from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { ArchiveOperationsTeam } from "../components/archive-operations-team";
import { entitiesDataContext } from "../data/legal-entities.server";
import { legalEntityCount } from "../lib/operations-teams";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/operations-team";

/**
 * The Operations team's tabs, each a child route at its address plus
 * `path`: Details, its edit form, at the page's own address, then Members,
 * Used by and Changes.
 */
const tabs = [
  { label: "Details", path: "" },
  { label: "Members", path: "/members" },
  { label: "Used by", path: "/used-by" },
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
 * Archives the Operations team, then shows its page. Refused while it
 * operates any Legal Entity, which the page foresees but a Legal Entity
 * given it since can still bring about: the refusal, with the count, is
 * returned for the `clientAction` to say.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const intent = (await request.formData()).get("intent");
  if (intent !== "archive") throw data(null, { status: 400 });
  const archived = await context
    .get(entitiesDataContext)
    .archiveOperationsTeam(params.id);
  const page = `/settings/operations-teams/${params.id}`;
  if (!archived.ok) {
    if (archived.failure === "notFound") throw data(null, { status: 404 });
    return {
      refused: `it operates ${legalEntityCount(archived.legalEntities)}`,
      page,
    };
  }
  return redirect(page);
}

/**
 * Says it Archived the Operations team once it's done, or keeps the page
 * as it was, with an error toast, if it fails. A refusal says why,
 * "Couldn’t archive UK Payroll Team: it operates 2 legal entities", and
 * shows the page as it is now. The form submits the team's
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
  return [{ title: loaderData?.operationsTeam.name ?? "Settings" }];
}

/**
 * An Operations team's page, under Settings' Operations teams tab: its
 * header, with its name, whether it's Archived as a badge, Archive, unless
 * it is, and its Country and Region, above its tabs, Details, Members, Used
 * by and Changes, and the tab below them.
 */
export default function OperationsTeam({ loaderData }: Route.ComponentProps) {
  const { operationsTeam, legalEntities } = loaderData;
  useLeaveUnsaved();
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const base = `/settings/operations-teams/${operationsTeam.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        title={operationsTeam.name}
        badges={operationsTeam.archived && <ArchivedBadge />}
        actions={
          !operationsTeam.archived && (
            <ArchiveOperationsTeam
              name={operationsTeam.name}
              legalEntities={legalEntities}
            />
          )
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
          href: `${base}${tab.path}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

/**
 * An unknown Operations team: not found, under the Operations teams tab.
 * Anything else goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="operations-team-not-found"
      className="flex flex-col gap-4"
    >
      <h2 id="operations-team-not-found" className="text-xl font-semibold">
        Operations team not found
      </h2>
      <p className="text-sm text-muted-foreground">
        <Link to="/settings" className="underline">
          Pick an operations team from the list.
        </Link>
      </p>
    </section>
  );
}
