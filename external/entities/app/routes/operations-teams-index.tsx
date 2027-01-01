import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { OperationsTeamIcon } from "../components/record-icons";
import { operationsTeamNoun } from "../lib/nouns";

export default function OperationsTeamsIndex() {
  return <NothingChosen icon={OperationsTeamIcon} noun={operationsTeamNoun} />;
}
