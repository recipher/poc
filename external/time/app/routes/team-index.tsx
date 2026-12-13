import { useOutletContext } from "react-router";

import { WhosOffRegion } from "../components/whos-off";
import type { TeamOutlet } from "./team";

/**
 * Beside Team's list when no Worker is chosen: who's off this week and
 * next. Below `md` it doesn't show, as the list folds it above itself.
 */
export default function TeamIndex() {
  const { whosOff, search } = useOutletContext<TeamOutlet>();
  return <WhosOffRegion whosOff={whosOff} search={search} />;
}
