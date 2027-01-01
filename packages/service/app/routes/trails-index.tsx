import { QueueListIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { trailNoun } from "../lib/noun";

export default function NoTrailChosen() {
  return <NothingChosen icon={QueueListIcon} noun={trailNoun} />;
}
