import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { MilestoneSetIcon } from "../components/record-icons";
import { milestoneSetNoun } from "../lib/nouns";

export default function MilestoneSetsIndex() {
  return <NothingChosen icon={MilestoneSetIcon} noun={milestoneSetNoun} />;
}
