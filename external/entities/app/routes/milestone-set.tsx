import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, redirect, useLocation } from "react-router";

import { MilestoneList } from "../components/milestone-list";
import { MilestoneSetActions } from "../components/milestone-set-actions";
import {
  BackToMilestoneSets,
  MilestoneSetNotFound,
} from "../components/milestone-set-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetPageOf,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import { milestoneSetKindNames } from "../lib/milestone-sets";
import { payFrequencyNames } from "../lib/pay-groups";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/milestone-set";

/**
 * The Milestone set's tabs, each a child route at its address plus `path`:
 * Used by, the index, at the page's own address, then Versions and Changes.
 */
const tabs = [
  { label: "Used by", path: "" },
  { label: "Versions", path: "/versions" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Milestone set, Archived or not, whatever the list shows, with its
 * latest version: Not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const milestoneSet = await context
    .get(entitiesDataContext)
    .findMilestoneSet(params.id);
  if (!milestoneSet) throw data(null, { status: 404 });
  return { milestoneSet };
}

/** What each of the header's forms' `intent`s does, and fails as. */
const verbs = {
  "make-default": "make default",
  archive: "archive",
  restore: "restore",
} as const;

const isIntent = (value: unknown): value is keyof typeof verbs =>
  typeof value === "string" && Object.hasOwn(verbs, value);

/**
 * Makes the Milestone set the default, Archives it or restores it, as the
 * form's `intent` says, then shows its page, keeping only the list's
 * search: a page of its Changes stays behind. A refusal the page didn't
 * foresee, Make default of a set Archived meanwhile, or an Archive of one
 * made the default meanwhile, is returned, for the `clientAction` to say
 * why.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const intent = (await request.formData()).get("intent");
  if (!isIntent(intent)) throw data(null, { status: 400 });
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "make-default"
      ? await entities.makeMilestoneSetDefault(params.id)
      : intent === "archive"
        ? await entities.archiveMilestoneSet(params.id)
        : await entities.restoreMilestoneSet(params.id);
  const page = milestoneSetPageOf(url, params.id);
  if (!written.ok) {
    switch (written.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "archived":
        return { refused: "it’s archived now", page };
      case "default":
        return { refused: "it’s the default now", page };
    }
  }
  return redirect(page);
}

/**
 * Says what it did once it's done, "Spare is now the default", "Archived
 * Spare", or keeps the page as it was, with an error toast, if it fails.
 * A refusal says why, "Couldn’t archive Spare: it’s the default now", and
 * shows the page as it is now. Each form submits the set's
 * `milestoneSetName` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request);
  if (written && "refused" in written) {
    const intent = form.get("intent");
    const verb = isIntent(intent) ? verbs[intent] : verbs.archive;
    return leaveUnsaved(
      `Couldn’t ${verb} ${String(form.get("milestoneSetName"))}: ${written.refused}`,
      written.page,
    );
  }
  return written;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.milestoneSet.name ?? "Milestone Sets" }];
}

/**
 * A Milestone set's page, beside the list: its header, with its name,
 * Default and Archived badges, and its Pay frequency, kind and latest
 * version, and its actions (Edit, Make default unless it's the default,
 * and Archive, or Restore once Archived), then the latest version's
 * Milestones in order, above its tabs and the tab below them.
 */
export default function MilestoneSet({ loaderData }: Route.ComponentProps) {
  const { milestoneSet } = loaderData;
  useLeaveUnsaved();
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useMilestoneSetSearch();
  const base = `/milestones/${milestoneSet.id}`;

  return (
    <article className="flex flex-col gap-4">
      <BackToMilestoneSets />
      <RecordHeader
        title={milestoneSet.name}
        badges={
          <>
            {milestoneSet.isDefault && (
              <Badge variant="secondary">Default</Badge>
            )}
            {milestoneSet.archived && <ArchivedBadge />}
          </>
        }
        actions={<MilestoneSetActions milestoneSet={milestoneSet} />}
        details={[
          {
            label: "Pay frequency",
            value: payFrequencyNames[milestoneSet.frequency],
          },
          { label: "Kind", value: milestoneSetKindNames[milestoneSet.kind] },
          {
            label: "Latest version",
            value: `Version ${milestoneSet.version.number}`,
          },
        ]}
      />
      <MilestoneList milestones={milestoneSet.version.milestones} />
      <TabBar
        label="Milestone set"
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
 * An unknown Milestone set: not found, beside the list. Anything else goes
 * to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <MilestoneSetNotFound error={error} />;
}
