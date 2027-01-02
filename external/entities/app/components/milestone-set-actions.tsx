import { PencilIcon, StarIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { useSubmission } from "@poc/ui/react-router";
import { Form, Link } from "react-router";

import { ArchiveRecord } from "./archive-record";
import { DisabledArchiveButton } from "./disabled-archive-button";
import { RestoreForm } from "./restore-form";
import {
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import type { MilestoneSet } from "../lib/milestone-sets";
import { milestoneSetNoun } from "../lib/nouns";

export function MilestoneSetActions({
  milestoneSet,
}: {
  milestoneSet: MilestoneSet;
}) {
  const search = useMilestoneSetSearch();
  const { running: making } = useSubmission({ intent: "make-default" });
  if (milestoneSet.archived) {
    return (
      <RestoreForm nameField="milestoneSetName" name={milestoneSet.name} />
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link
          to={{
            pathname: `${milestoneSetsPath}/${milestoneSet.id}/edit`,
            search,
          }}
        >
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      {!milestoneSet.isDefault && (
        <Form method="post">
          <input
            type="hidden"
            name="milestoneSetName"
            value={milestoneSet.name}
          />
          <Button
            type="submit"
            name="intent"
            value="make-default"
            variant="outline"
            size="sm"
            disabled={making}
          >
            <StarIcon aria-hidden className="size-4" />
            Make default
          </Button>
        </Form>
      )}
      <ArchiveMilestoneSet milestoneSet={milestoneSet} />
    </div>
  );
}

function ArchiveMilestoneSet({
  milestoneSet: { name, isDefault },
}: {
  milestoneSet: MilestoneSet;
}) {
  if (isDefault) {
    return <DisabledArchiveButton why="Make another set the default first" />;
  }
  return (
    <ArchiveRecord
      noun={milestoneSetNoun}
      nameField="milestoneSetName"
      name={name}
      effects="Pay groups that name it keep it, but it can’t be newly chosen."
    />
  );
}
