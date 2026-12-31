import { ArrowUturnLeftIcon } from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { toastSuccess } from "@poc/ui/components/sonner";
import { exactTime } from "@poc/ui/lib/relative-time";
import { useState } from "react";
import { data, Form, Link, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { MilestoneList } from "../components/milestone-list";
import { MilestoneSetHeader } from "../components/milestone-set-header";
import {
  BackToMilestoneSets,
  MilestoneSetNotFound,
} from "../components/milestone-set-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  keepMilestoneSetSearch,
  milestoneSetPageOf,
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import type { MilestoneSetWithOneVersion } from "../lib/milestone-sets";
import {
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/milestone-set-version";

export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const found = await context
    .get(entitiesDataContext)
    .findMilestoneSetVersion(params.id, params.version);
  if (!found) throw data(null, { status: 404 });
  return found;
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  if ((await request.formData()).get("intent") !== "revert") {
    throw data(null, { status: 400 });
  }
  const reverted = await context
    .get(entitiesDataContext)
    .revertMilestoneSet(params.id, params.version);
  const page = milestoneSetPageOf(url, params.id);
  if (!reverted.ok) {
    switch (reverted.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "archived":
        return { refused: "it’s Archived now", page };
      case "invalid":
        return {
          refused: reverted.reasons.join("; "),
          page: url.pathname + keepMilestoneSetSearch(url.search),
        };
    }
  }
  if (!reverted.reverted) return { unchanged: true as const, page };
  return redirect(page);
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const name = String(form.get("milestoneSetName"));
  const version = String(form.get("version"));
  const written = await toastSubmission(
    serverAction,
    request,
    "milestoneSetName",
  );
  if (written && "refused" in written) {
    return leaveUnsaved(
      `Couldn’t revert ${name} to version ${version}: ${written.refused}`,
      written.page,
    );
  }
  if (written && "unchanged" in written) {
    toastSuccess(`${name} already matches version ${version}`);
    return redirect(written.page);
  }
  return written;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `${loaderData.milestoneSet.name}: version ${loaderData.version.number}`
        : "Milestone Sets",
    },
  ];
}

function RevertMilestoneSet({
  name,
  number,
}: {
  name: string;
  number: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
          Revert to this version
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            Revert {name} to version {number}?
          </DialogTitle>
          <DialogDescription>
            This makes a new version, the latest, with version {number}’s
            Milestones. No version is removed, so Schedules built on them keep
            them.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="milestoneSetName" value={name} />
          <input type="hidden" name="version" value={number} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" name="intent" value="revert">
              Revert
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export default function MilestoneSetVersion({
  loaderData,
}: Route.ComponentProps) {
  const { milestoneSet, version }: MilestoneSetWithOneVersion = loaderData;
  useLeaveUnsaved();
  const search = useMilestoneSetSearch();
  const latest = version.number === milestoneSet.latestVersion;

  return (
    <article className="flex flex-col gap-4">
      <MilestoneSetHeader
        back={<BackToMilestoneSets />}
        milestoneSet={milestoneSet}
        badges={
          <Badge variant="outline">
            {latest ? "Latest version" : "Older version"}
          </Badge>
        }
        actions={
          !latest &&
          !milestoneSet.archived && (
            <RevertMilestoneSet
              name={milestoneSet.name}
              number={version.number}
            />
          )
        }
        details={[
          { label: "Version", value: `Version ${version.number}` },
          {
            label: "Latest version",
            value: `Version ${milestoneSet.latestVersion}`,
          },
          {
            label: "Made",
            value: (
              <>
                {version.madeBy.name},{" "}
                <time
                  dateTime={version.madeAt.toISOString()}
                  // In the reader's time zone, which the server doesn't know.
                  suppressHydrationWarning
                >
                  {exactTime(version.madeAt)}
                </time>
              </>
            ),
          },
          ...(version.revertedFrom === null
            ? []
            : [
                {
                  label: "Reverted from",
                  value: `Version ${version.revertedFrom}`,
                },
              ]),
        ]}
      />
      <Link
        to={{
          pathname: `${milestoneSetsPath}/${milestoneSet.id}/versions`,
          search,
        }}
        className="self-start text-sm underline"
      >
        All versions
      </Link>
      <MilestoneList milestones={version.milestones} />
    </article>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <MilestoneSetNotFound error={error} />;
}
