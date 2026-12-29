import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, redirect, useLocation } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { MilestoneList } from "../components/milestone-list";
import { MilestoneSetHeader } from "../components/milestone-set-header";
import { MilestoneSetActions } from "../components/milestone-set-actions";
import {
  BackToMilestoneSets,
  MilestoneSetNotFound,
} from "../components/milestone-set-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetPageOf,
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/milestone-set";

const tabs = [
  { label: "Used by", path: "" },
  { label: "Versions", path: "/versions" },
  { label: "Changes", path: "/changes" },
];

export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const milestoneSet = await context
    .get(entitiesDataContext)
    .findMilestoneSet(params.id);
  if (!milestoneSet) throw data(null, { status: 404 });
  return { milestoneSet };
}

const verbs = {
  "make-default": "make default",
  archive: "archive",
  restore: "restore",
} as const;

const isIntent = (value: unknown): value is keyof typeof verbs =>
  typeof value === "string" && Object.hasOwn(verbs, value);

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(
    serverAction,
    request,
    "milestoneSetName",
  );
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

export default function MilestoneSet({ loaderData }: Route.ComponentProps) {
  const { milestoneSet } = loaderData;
  useLeaveUnsaved();
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useMilestoneSetSearch();
  const base = `${milestoneSetsPath}/${milestoneSet.id}`;

  return (
    <article className="flex flex-col gap-4">
      <MilestoneSetHeader
        back={<BackToMilestoneSets />}
        milestoneSet={milestoneSet}
        actions={<MilestoneSetActions milestoneSet={milestoneSet} />}
        details={[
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

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <MilestoneSetNotFound error={error} />;
}
