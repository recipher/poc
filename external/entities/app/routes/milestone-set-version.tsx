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

/**
 * The Milestone set's version `version`, Archived or not, with the set as
 * it is now: Not found for an unknown or malformed id or version.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const found = await context
    .get(entitiesDataContext)
    .findMilestoneSetVersion(params.id, params.version);
  if (!found) throw data(null, { status: 404 });
  return found;
}

/**
 * Reverts the Milestone set to this version, then shows its page, keeping
 * the list's search. A refusal the page didn't foresee, a set Archived
 * meanwhile, or a version that fails today's rules, is returned, for the
 * `clientAction` to say why, with the page to show: the set's, or this
 * one's. A version the latest already matches writes nothing, and says so
 * with the set's page.
 */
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
        return { refused: "it’s archived now", page };
      case "invalid":
        return {
          refused: reverted.reasons.join("; "),
          page: url.pathname + keepMilestoneSetSearch(url.search),
        };
    }
  }
  // Nothing to revert: the page says so, rather than that it reverted.
  if (!reverted.reverted) return { unchanged: true as const, page };
  return redirect(page);
}

/**
 * Says what it did once it's done, "Reverted Busy to version 2", or keeps
 * the page as it was, with an error toast, if it fails. A refusal says
 * why, "Couldn’t revert Busy to version 2: it’s archived now", and shows
 * the page it returned. A version the latest already matches says so,
 * "Busy already matches version 2", and shows the set's page. The form
 * submits the set's `milestoneSetName` and the `version`, for the toast.
 */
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

/**
 * Revert to this version, on an older version of an open set. It asks to
 * confirm in a dialog, saying it makes a new version, then posts
 * `intent=revert`, closing the dialog, so a failure's toast shows on the
 * page.
 */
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
            milestones. No version is removed, so schedules built on them keep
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

/**
 * A Milestone set version's page, beside the list, in place of the set's:
 * its header, with the set's name, its Default and Archived badges, and
 * whether this is its latest version, the set's Pay frequency and kind,
 * this version, the latest, and who made this one, when and from what,
 * then its Milestones in order, read-only, as a schedule built on it sees
 * them. An older version of an open set has Revert to this version.
 */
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

/**
 * An unknown Milestone set or version: not found, beside the list.
 * Anything else goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <MilestoneSetNotFound error={error} />;
}
