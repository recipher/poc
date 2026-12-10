import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import {
  data,
  Form,
  isRouteErrorResponse,
  Link,
  Outlet,
  redirect,
  useLocation,
} from "react-router";

import { ArchiveLegalEntity } from "../components/archive-legal-entity";
import {
  entitiesDataContext,
  type LegalEntity as LegalEntityRecord,
} from "../data/legal-entities.server";
import { keepListSearch, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity";

/**
 * The Legal Entity's tabs, each a child route at its address plus `path`.
 * Another tab is another child route and another entry here.
 */
const tabs = [
  { label: "Details", path: "" },
  { label: "Changes", path: "/changes" },
];

/** What the Legal Entity's tabs get from its page. */
export interface LegalEntityOutletContext {
  legalEntity: LegalEntityRecord;
}

/**
 * The Legal Entity, Archived or not, whatever the list shows: Not found for
 * an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const legalEntity = await context
    .get(entitiesDataContext)
    .findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  return { legalEntity };
}

/**
 * Archives or restores the Legal Entity, as the form's `intent` says, then
 * shows its page, keeping only the list's search: a tab's page stays
 * behind. Allowed whether or not the Account it belongs to is Archived.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const intent = (await request.formData()).get("intent");
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "archive"
      ? await entities.archiveLegalEntity(params.id)
      : intent === "restore"
        ? await entities.restoreLegalEntity(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) throw data(null, { status: 404 });
  return redirect(`/entities/${params.id}${keepListSearch(url.search)}`);
}

/**
 * Keeps the page as it was, with an error toast, if an Archive or restore
 * fails. Each form submits the Legal Entity's `legalName` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.legalEntity.legalName ?? "Legal Entities" }];
}

/** Whom a Legal Entity belongs to, as a badge: an Account's name, or Internal. */
function BelongsToBadge({ legalEntity }: { legalEntity: LegalEntityRecord }) {
  return legalEntity.belongsTo ? (
    <Badge variant="outline">{legalEntity.belongsTo.name}</Badge>
  ) : (
    <Badge variant="secondary">Internal</Badge>
  );
}

/**
 * What an Administrator may do with the Legal Entity: Edit and Archive, or
 * Restore once it's Archived.
 */
function Actions({
  legalEntity,
  search,
}: {
  legalEntity: LegalEntityRecord;
  search: string;
}) {
  if (legalEntity.archived) {
    // Restoring is quick to undo, so it doesn't ask.
    return (
      <Form method="post">
        <input type="hidden" name="legalName" value={legalEntity.legalName} />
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
        <Link to={{ pathname: `/entities/${legalEntity.id}/edit`, search }}>
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      <ArchiveLegalEntity legalName={legalEntity.legalName} />
    </div>
  );
}

/** Back to the list, below `md`, where the list isn't beside the page. */
function BackToList() {
  const search = useListSearch();
  return (
    <Link
      to={{ pathname: "/entities", search }}
      aria-label="All legal entities"
      className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A Legal Entity's page, beside the list: its header, with whom it belongs
 * to and whether it's Archived, its actions (Edit and Archive, or Restore),
 * and a summary line of its Country and
 * registration number, above its tabs, and the current tab below them.
 */
export default function LegalEntity({ loaderData }: Route.ComponentProps) {
  const { legalEntity } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = `/entities/${legalEntity.id}`;
  useSubmissionToast();

  return (
    <article className="flex flex-col gap-4">
      <BackToList />
      <RecordHeader
        title={legalEntity.legalName}
        badges={
          <>
            <BelongsToBadge legalEntity={legalEntity} />
            {legalEntity.archived && <ArchivedBadge />}
          </>
        }
        summary={
          <>
            <CountryWithFlag country={legalEntity.country} />
            <span>
              {legalEntity.registrationNumber ?? "No registration number"}
            </span>
          </>
        }
        actions={<Actions legalEntity={legalEntity} search={search} />}
        details={[]}
      />
      <TabBar
        label="Legal entity"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet context={{ legalEntity } satisfies LegalEntityOutletContext} />
    </article>
  );
}

/**
 * An unknown Legal Entity: not found, beside the list. Anything else goes to
 * the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="legal-entity-not-found"
      className="flex flex-col gap-4"
    >
      <BackToList />
      <h2 id="legal-entity-not-found" className="text-xl font-semibold">
        Legal entity not found
      </h2>
      <p className="text-sm text-muted-foreground">
        Pick a legal entity from the list.
      </p>
    </section>
  );
}
