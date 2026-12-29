import {
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import { BackToList, NotFoundBesideList } from "./beside-list";

/** Back to the Milestone sets list, keeping its search. */
export function BackToMilestoneSets() {
  const search = useMilestoneSetSearch();
  return (
    <BackToList
      to={{ pathname: milestoneSetsPath, search }}
      label="All milestone sets"
    />
  );
}

/** A route's error boundary for an unknown Milestone set. */
export function MilestoneSetNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToMilestoneSets />}
      heading="Milestone set not found"
      hint="Pick a milestone set from the list."
    />
  );
}
