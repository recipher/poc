import { useOutletContext } from "react-router";

import { WhosOffRegion } from "../components/whos-off";
import type { TeamOutlet } from "./team";

export default function TeamIndex() {
  const { whosOff, search } = useOutletContext<TeamOutlet>();
  return <WhosOffRegion whosOff={whosOff} search={search} />;
}
