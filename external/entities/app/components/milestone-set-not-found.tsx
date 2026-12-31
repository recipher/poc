import {
  milestoneSetsPath,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import { BackToList, NotFoundBesideList } from "./beside-list";

export function BackToMilestoneSets() {
  const search = useMilestoneSetSearch();
  return (
    <BackToList
      to={{ pathname: milestoneSetsPath, search }}
      label="All Milestone sets"
    />
  );
}

export function MilestoneSetNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToMilestoneSets />}
      heading="Milestone set not found"
      hint="Pick a Milestone set from the list."
    />
  );
}
